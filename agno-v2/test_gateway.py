import json
from pathlib import Path
import secrets
import sys
import unittest

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parent))
from app.main import app, build_actions
from app.schemas import GatewayRequest
from app.main import run_gateway
from app.core.agent_factory import ModelSettings

MODEL = 'example/demo:free'
SETTINGS = ModelSettings(MODEL, (MODEL,), secrets.token_urlsafe(32))


def completion(message):
    return httpx.Response(200, json={
        'id': 'synthetic', 'object': 'chat.completion', 'created': 1, 'model': MODEL,
        'choices': [{'index': 0, 'message': message, 'finish_reason': 'tool_calls' if message.get('tool_calls') else 'stop'}],
    })


class GatewayTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        from dataclasses import replace
        from unittest.mock import patch
        from app.backend import settings
        self.patch = patch('app.backend.settings', replace(settings, internal_service_token=secrets.token_urlsafe(32)))
        self.patch.start()
        self.addCleanup(self.patch.stop)

    def request(self, message='Harga rendang?'):
        return GatewayRequest(message=message, tenantSlug='demo-padang', sessionId='synthetic-session', context='synthetic-context')

    async def test_unavailable_actions_follow_customer_intent(self):
        self.assertEqual(build_actions('saya ingin pesen dendeng balado 2', [], 'unavailable'), [
            {'id': 'menu-section', 'type': 'navigate', 'label': 'Lihat menu lengkap', 'target': '#menu'},
        ])
        self.assertEqual(build_actions('Ada meja untuk 2 orang?', [], 'unavailable'), [
            {'id': 'reservation-form', 'type': 'navigate', 'label': 'Buka form reservasi', 'target': '#reservasi'},
        ])
        self.assertEqual(build_actions('Apakah restoran menyediakan parkir?', [], 'unavailable'), [])

    async def test_answer_without_tool_evidence_abstains(self):
        result = await run_gateway(self.request(), model_settings=SETTINGS,
            model_transport=httpx.MockTransport(lambda _: completion({'role': 'assistant', 'content': 'Rendang Rp99.000, buka 24 jam.'})))
        self.assertNotIn('99.000', result['message'])
        self.assertEqual(result['attempted_requests'], 1)
        self.assertEqual(result['cards'], [])

    async def test_general_conversation_can_answer_without_forcing_faq(self):
        result = await run_gateway(self.request('Boleh bantu saya?'), model_settings=SETTINGS,
            model_transport=httpx.MockTransport(lambda _: completion({'role': 'assistant', 'content': 'Tentu, saya bantu. Mau mencari informasi apa?'})))
        self.assertEqual(result['status'], 'ok')
        self.assertEqual(result['message'], 'Tentu, saya bantu. Mau mencari informasi apa?')
        self.assertEqual(result['cards'], [])
        self.assertEqual(result['attempted_requests'], 1)

    async def test_unknown_restaurant_fact_does_not_use_unscoped_model_reply(self):
        result = await run_gateway(self.request('Ada Wi-Fi gratis?'), model_settings=SETTINGS,
            model_transport=httpx.MockTransport(lambda _: completion({'role': 'assistant', 'content': 'Restoran kami punya Wi-Fi gratis.'})),
            api_transport=httpx.MockTransport(lambda _: httpx.Response(200, json={'data': [], 'source': 'restaurant_knowledge'})))
        self.assertEqual(result['status'], 'ok')
        self.assertNotIn('Wi-Fi gratis', result['message'])
        self.assertIn('belum menemukan informasi yang cukup', result['message'])
        self.assertEqual(result['attempted_requests'], 0)

    async def test_vague_reservation_request_gets_natural_clarification(self):
        result = await run_gateway(self.request('Bisa booking?'), model_settings=SETTINGS,
            model_transport=httpx.MockTransport(lambda _: completion({'role': 'assistant', 'content': 'Bisa.'})))
        self.assertEqual(result['status'], 'ok')
        self.assertEqual(result['message'], 'Tentu, saya bisa bantu cek meja. Sebutkan tanggal, jam, dan jumlah tamu yang diinginkan.')

    async def test_follow_up_reservation_details_open_prefilled_form(self):
        action = build_actions(
            'Jam 19 untuk 4 orang.', [], 'ok',
            reservation_context='23 desember 2026 saya mau reservasi tempat. Jam 19 untuk 4 orang.',
        )[0]
        self.assertEqual(action['type'], 'reservation')
        self.assertEqual(action['date'], '2026-12-23')
        self.assertEqual(action['time'], '19:00')
        self.assertEqual(action['partySize'], 4)
        corrected = build_actions(
            'jam 2 siang', [], 'ok',
            reservation_context='23 desember 2026 saya mau reservasi tempat jam 2 untuk 2 orang. jam 2 siang',
        )[0]
        self.assertEqual(corrected['time'], '14:00')
        self.assertEqual(corrected['partySize'], 2)
        standalone = build_actions(
            '14.00', [], 'ok',
            reservation_context='Besok reservasi meja untuk 2 orang. 14.00',
        )[0]
        self.assertEqual(standalone['time'], '14:00')

    async def test_http_contract_auth_invalid_payload_and_production_routes(self):
        from app.config import settings
        from dataclasses import replace
        from unittest.mock import patch
        key = secrets.token_urlsafe(32)
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url='http://test') as client:
            with patch('app.main.settings', replace(settings, service_api_key=key)):
                self.assertEqual((await client.get('/health')).status_code, 200)
                self.assertEqual((await client.post('/turn', json=self.request().model_dump())).status_code, 401)
                headers = {'x-assistant-service-token': key}
                response = await client.post('/turn', json={**self.request().model_dump(), 'tenantId': 'other'}, headers=headers)
                self.assertEqual(response.status_code, 422)
                response = await client.post('/turn', json=self.request('Halo!').model_dump(), headers=headers)
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.json()['attempted_requests'], 0)
                for path in ['/playground', '/api/playground/runs', '/api/playground/scenarios']:
                    self.assertEqual((await client.get(path)).status_code, 404)
                self.assertEqual((await client.post('/api/playground/chat', json={'message': 'Halo'})).status_code, 404)

    async def test_menu_from_tool_survives_but_invented_price_does_not(self):
        calls = []
        def model(request):
            calls.append(json.loads(request.content))
            if len(calls) == 1:
                return completion({'role': 'assistant', 'content': None, 'tool_calls': [{'id': 'menu', 'type': 'function', 'function': {'name': 'search_menu', 'arguments': '{}'}}]})
            return completion({'role': 'assistant', 'content': 'Rendang Rp99.000.'})
        def api(request):
            self.assertEqual(request.url.path, '/api/v1/internal/tenants/demo-padang/menu')
            return httpx.Response(200, json={'data': [{'id': 'demo', 'name': 'Rendang', 'description': 'Demo', 'price': 35000, 'isAvailable': True}], 'source': 'restaurant_api'})
        result = await run_gateway(self.request(), model_settings=SETTINGS, model_transport=httpx.MockTransport(model), api_transport=httpx.MockTransport(api))
        self.assertEqual(result['status'], 'ok')
        self.assertIn('35.000', result['message'])
        self.assertNotIn('99.000', result['message'])
        self.assertEqual(result['attempted_requests'], 2)
        self.assertEqual(result['actions'][0]['target'], '#menu')

    async def test_spicy_recommendation_uses_menu_description_without_model(self):
        def forbidden(_):
            self.fail('Recommendation should use the live menu directly')
        menu = {'data': [
            {'id': '11111111-1111-4111-8111-111111111111', 'name': 'Ayam pop', 'description': 'Ayam lembut disajikan dengan sambal merah terpisah.', 'price': 30000, 'isAvailable': True},
            {'id': '22222222-2222-4222-8222-222222222222', 'name': 'Dendeng balado', 'description': 'Irisan daging sapi dengan sambal cabai merah.', 'price': 38000, 'isAvailable': True},
            {'id': '33333333-3333-4333-8333-333333333333', 'name': 'Telur balado', 'description': 'Telur dengan sambal cabai merah.', 'price': 12000, 'isAvailable': True},
        ], 'source': 'restaurant_api'}
        result = await run_gateway(self.request('Rekomendasi menu masakan Padang yang pedas dong'), model_settings=SETTINGS,
            model_transport=httpx.MockTransport(forbidden), api_transport=httpx.MockTransport(lambda _: httpx.Response(200, json=menu)))
        self.assertIn('Dendeng balado', result['message'])
        self.assertIn('Telur balado', result['message'])
        self.assertNotIn('Yang paling mendekati rasa', result['message'])
        self.assertEqual(result['attempted_requests'], 0)

    async def test_savory_recommendation_uses_santan_and_spice_description(self):
        def forbidden(_):
            self.fail('Recommendation should use the live menu directly')
        menu = {'data': [
            {'id': '11111111-1111-4111-8111-111111111111', 'name': 'Rendang sapi', 'description': 'Daging sapi dengan santan dan rempah pekat.', 'price': 35000, 'isAvailable': True},
            {'id': '22222222-2222-4222-8222-222222222222', 'name': 'Es jeruk', 'description': 'Perasan jeruk segar.', 'price': 15000, 'isAvailable': True},
        ], 'source': 'restaurant_api'}
        result = await run_gateway(self.request('Kalau yang gurih apa menu masakan Padang?'), model_settings=SETTINGS,
            model_transport=httpx.MockTransport(forbidden), api_transport=httpx.MockTransport(lambda _: httpx.Response(200, json=menu)))
        self.assertIn('Rendang sapi', result['message'])
        self.assertIn('santan', result['message'])
        self.assertEqual(result['attempted_requests'], 0)

    async def test_menu_lookup_answers_from_catalogue(self):
        def forbidden(_):
            self.fail('Menu lookup should use the live menu directly')
        menu = {'data': [
            {'id': '11111111-1111-4111-8111-111111111111', 'name': 'Dendeng balado', 'description': 'Daging dengan sambal cabai.', 'price': 38000, 'isAvailable': True},
        ], 'source': 'restaurant_api'}
        result = await run_gateway(self.request('Kalau tunjang ada tidak?'), model_settings=SETTINGS,
            model_transport=httpx.MockTransport(forbidden), api_transport=httpx.MockTransport(lambda _: httpx.Response(200, json=menu)))
        self.assertIn('tunjang belum tercantum', result['message'])
        self.assertEqual(result['attempted_requests'], 0)
        result = await run_gateway(self.request('Menu apa saja yang tersedia?'), model_settings=SETTINGS,
            model_transport=httpx.MockTransport(forbidden), api_transport=httpx.MockTransport(lambda _: httpx.Response(200, json=menu)))
        self.assertIn('Dendeng balado', result['message'])
        self.assertNotIn('belum tercantum', result['message'])

    async def test_combined_taste_recommendation_respects_both_preferences(self):
        def forbidden(_):
            self.fail('Combined recommendation should use the live menu directly')
        menu = {'data': [
            {'id': '11111111-1111-4111-8111-111111111111', 'name': 'Rendang sapi', 'description': 'Daging sapi dengan santan dan rempah pekat.', 'price': 35000, 'isAvailable': True},
            {'id': '22222222-2222-4222-8222-222222222222', 'name': 'Dendeng balado', 'description': 'Daging dengan sambal cabai merah.', 'price': 38000, 'isAvailable': True},
        ], 'source': 'restaurant_api'}
        result = await run_gateway(self.request('Rekomendasi yang tidak pedas dan gurih dong'), model_settings=SETTINGS,
            model_transport=httpx.MockTransport(forbidden), api_transport=httpx.MockTransport(lambda _: httpx.Response(200, json=menu)))
        self.assertIn('Rendang sapi', result['message'])
        self.assertNotIn('Dendeng balado', result['message'])
        self.assertEqual(result['attempted_requests'], 0)

    async def test_explicit_order_returns_customer_confirmation_action(self):
        from app.main import run_gateway
        def forbidden(_):
            self.fail('Explicit item and quantity should not depend on model tool selection')
        item_id = '11111111-1111-4111-8111-111111111111'
        def api(request):
            self.assertEqual(request.url.path, '/api/v1/internal/tenants/demo-padang/menu')
            return httpx.Response(200, json={'data': [{'id': item_id, 'name': 'Rendang sapi', 'description': 'Demo', 'price': 35000, 'isAvailable': True}], 'source': 'restaurant_api'})
        result = await run_gateway(self.request('Saya mau pesan 2 porsi Rendang sapi'), model_settings=SETTINGS,
            model_transport=httpx.MockTransport(forbidden), api_transport=httpx.MockTransport(api))
        self.assertEqual(result['status'], 'ok')
        self.assertEqual(result['actions'], [
            {'id': item_id, 'type': 'order', 'label': 'Tambah Rendang sapi ke pesanan', 'itemId': item_id, 'itemName': 'Rendang sapi', 'unitPrice': 35000, 'quantity': 2},
            {'id': 'menu-section', 'type': 'navigate', 'label': 'Lihat menu lengkap', 'target': '#menu'},
        ])
        self.assertEqual(result['attempted_requests'], 0)

    async def test_multi_item_order_accepts_shared_quantity_follow_up(self):
        menu = {'data': [
            {'id': '11111111-1111-4111-8111-111111111111', 'name': 'Ayam pop', 'description': 'Demo', 'price': 28000, 'isAvailable': True},
            {'id': '22222222-2222-4222-8222-222222222222', 'name': 'Es teh tawar', 'description': 'Demo', 'price': 5000, 'isAvailable': True},
        ], 'source': 'restaurant_api'}
        api = httpx.MockTransport(lambda _: httpx.Response(200, json=menu))
        first = await run_gateway(self.request('Aku mau pesan ayam pop, es teh tawar'), model_settings=SETTINGS,
            model_transport=httpx.MockTransport(lambda _: self.fail('Order parsing should not call model')), api_transport=api)
        self.assertIn('masing-masing', first['message'])
        second_request = self.request('Masing-masing 1')
        second_request = second_request.model_copy(update={'history': [
            {'role': 'user', 'content': 'Aku mau pesan ayam pop, es teh tawar'},
            {'role': 'assistant', 'content': first['message']},
        ]})
        second = await run_gateway(second_request, model_settings=SETTINGS,
            model_transport=httpx.MockTransport(lambda _: self.fail('Order parsing should not call model')), api_transport=api)
        self.assertEqual(sorted((action['itemName'], action['quantity']) for action in second['actions'] if action['type'] == 'order'), [
            ('Ayam pop', 1), ('Es teh tawar', 1),
        ])

    async def test_empty_knowledge_abstains_without_inference(self):
        def forbidden(_):
            self.fail('Empty policy evidence must not invoke model')
        result = await run_gateway(self.request('Boleh membawa kue?'), model_settings=SETTINGS,
            model_transport=httpx.MockTransport(forbidden),
            api_transport=httpx.MockTransport(lambda _: httpx.Response(200, json={'data': [], 'source': 'restaurant_knowledge'})))
        self.assertIn('belum menemukan informasi yang cukup', result['message'])
        self.assertEqual(result['attempted_requests'], 0)

    async def test_facility_question_explains_missing_published_evidence(self):
        def forbidden(_):
            self.fail('Facility gap must not invoke model or invent facts')
        result = await run_gateway(self.request('Fasilitas di restoran apa saja?'), model_settings=SETTINGS,
            model_transport=httpx.MockTransport(forbidden),
            api_transport=httpx.MockTransport(lambda _: httpx.Response(200, json={'data': [], 'source': 'restaurant_knowledge'})))
        self.assertEqual(result['status'], 'ok')
        self.assertIn('fasilitas restoran belum dipublikasikan', result['message'])
        self.assertNotIn('parkir', result['message'].casefold())
        self.assertEqual(result['attempted_requests'], 0)

    async def test_published_knowledge_answers_directly_without_model(self):
        excerpt = {'documentId': '11111111-1111-4111-8111-111111111111', 'revision': 1, 'position': 0,
                   'title': 'Parkir restoran', 'text': 'Parkir demo gratis untuk dua jam pertama.'}
        result = await run_gateway(self.request('Ada parkir gratis?'), model_settings=SETTINGS,
            model_transport=httpx.MockTransport(lambda _: self.fail('Published FAQ should not invoke model')),
            api_transport=httpx.MockTransport(lambda _: httpx.Response(200, json={'data': [excerpt], 'source': 'restaurant_knowledge'})))
        self.assertEqual(result['status'], 'ok')
        self.assertEqual(result['message'], excerpt['text'])
        self.assertEqual(result['cards'][0]['type'], 'knowledge')
        self.assertEqual(result['attempted_requests'], 0)

    async def test_common_lost_item_and_rice_phrasing_uses_faq(self):
        excerpts = [
            {'documentId': '11111111-1111-4111-8111-111111111111', 'revision': 1, 'position': 0,
             'title': 'Barang tertinggal', 'text': 'Untuk barang tertinggal, tanyakan kepada staf melalui kanal resmi demo.'},
            {'documentId': '22222222-2222-4222-8222-222222222222', 'revision': 1, 'position': 0,
             'title': 'Nasi termasuk', 'text': 'Dalam data demo, nasi putih termasuk pada beberapa menu lauk yang disebutkan.'},
        ]
        for message, excerpt in zip(('Bagaimana mencari barang yang tertinggal?', 'Nasi sudah termasuk di menu lauk?'), excerpts):
            with self.subTest(message=message):
                result = await run_gateway(self.request(message), model_settings=SETTINGS,
                    model_transport=httpx.MockTransport(lambda _: self.fail('FAQ should not invoke model')),
                    api_transport=httpx.MockTransport(lambda _: httpx.Response(200, json={'data': [excerpt], 'source': 'restaurant_knowledge'})))
                self.assertEqual(result['message'], excerpt['text'])
                self.assertEqual(result['attempted_requests'], 0)

    async def test_provider_failure_reports_real_attempt(self):
        for status, category in [(429, 'rate_limited'), (402, 'credit_or_quota'), (503, 'upstream_error')]:
            result = await run_gateway(self.request(), model_settings=SETTINGS,
                model_transport=httpx.MockTransport(lambda _: httpx.Response(status, json={'error': {'message': 'synthetic'}})))
            self.assertEqual(result['status'], 'unavailable')
            self.assertEqual(result['attempted_requests'], 1)
            self.assertIn(category, [event['category'] for event in result['diagnostics']])
            self.assertTrue(result['actions'])

    async def test_model_timeout_and_invalid_tool_fall_back(self):
        def timeout(request):
            raise httpx.ReadTimeout('Synthetic timeout', request=request)
        result = await run_gateway(self.request(), model_settings=SETTINGS, model_transport=httpx.MockTransport(timeout))
        self.assertEqual(result['status'], 'unavailable')
        self.assertEqual(result['attempted_requests'], 1)
        self.assertIn('timeout', [event['category'] for event in result['diagnostics']])
        def invalid(_):
            return completion({'role': 'assistant', 'content': None, 'tool_calls': [{'id': 'write', 'type': 'function', 'function': {'name': 'cancel_reservation', 'arguments': '{}'}}]})
        result = await run_gateway(self.request(), model_settings=SETTINGS, model_transport=httpx.MockTransport(invalid))
        self.assertEqual(result['cards'], [])
        self.assertNotIn('berhasil', result['message'])
        self.assertLessEqual(result['attempted_requests'], 3)

    async def test_configuration_rejects_paid_models_and_custom_endpoints(self):
        from dataclasses import replace
        from unittest.mock import patch
        from app.config import settings, validate_model_settings
        base = replace(settings, model_api_key=secrets.token_urlsafe(32), model_id=MODEL,
            allowed_models=(MODEL,), model_base_url='https://openrouter.ai/api/v1')
        for bad in [replace(base, model_base_url='https://other.example/api'), replace(base, model_id='example/paid'),
                    replace(base, allowed_models=(MODEL, 'example/paid'))]:
            with patch('app.config.settings', bad):
                with self.assertRaises(RuntimeError):
                    validate_model_settings()

    async def test_playground_is_mock_only_and_bounded(self):
        from app.playground_server import app as simulator
        from app.playground import store
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=simulator), base_url='http://test') as client:
            response = await client.post('/api/playground/chat', json={'message': 'Menu sintetis?'})
            self.assertEqual(response.status_code, 200)
            self.assertIn('tanpa inference', response.json()['response'])
            self.assertEqual((await client.post('/api/playground/chat', json={'message': 'x' * 2001})).status_code, 422)
            for _ in range(110):
                store.create('Synthetic run')
            self.assertEqual(len(store.list()), 100)
            store.runs.clear()

    async def test_inference_loop_stops_at_three_requests(self):
        calls = []
        def model(_):
            calls.append(True)
            return completion({'role': 'assistant', 'content': None, 'tool_calls': [{'id': f'menu-{len(calls)}', 'type': 'function', 'function': {'name': 'search_menu', 'arguments': '{}'}}]})
        result = await run_gateway(self.request(), model_settings=SETTINGS, model_transport=httpx.MockTransport(model),
            api_transport=httpx.MockTransport(lambda _: httpx.Response(200, json={'data': [], 'source': 'restaurant_api'})))
        self.assertEqual(len(calls), 3)
        self.assertEqual(result['attempted_requests'], 3)
        self.assertNotEqual(result['status'], 'ok')
        self.assertIn('budget_exhausted', [event['category'] for event in result['diagnostics']])


if __name__ == '__main__':
    unittest.main()

import { Body, Controller, ForbiddenException, Get, Headers, HttpCode, Param, Post, Query, Res, UnauthorizedException } from "@nestjs/common";
import { timingSafeEqual } from "node:crypto";
import { verifyInternalContext } from "./internal-context";
import { RestaurantService } from "./restaurant.service";
import { MenuService } from "../menu/menu.service";
import { ChatSessionsService } from "./chat-sessions.service";
import { AvailabilityService } from "./availability.service";
import { ReservationService } from "./reservation.service";

export function authorizeInternalTool(service: string | undefined, context: string | undefined, session: string | undefined, slug: string) {
  const expected = process.env.INTERNAL_TOOL_SERVICE_TOKEN;
  const secret = process.env.INTERNAL_CONTEXT_SECRET;
  if (!expected || !secret || expected.length < 32 || secret.length < 32 || !service || service.length > 1024) throw new UnauthorizedException();
  const left = Buffer.from(service), right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) throw new UnauthorizedException();
  if (!context || context.length > 4096 || !session || session.length > 128 || !verifyInternalContext(context, slug, session, secret)) throw new ForbiddenException();
}

@Controller("internal/tenants/:slug")
export class InternalToolsController {
  constructor(private readonly restaurant: RestaurantService, private readonly menu: MenuService, private readonly sessions: ChatSessionsService, private readonly availability: AvailabilityService, private readonly reservations: ReservationService) {}
  @Get("restaurant")
  async info(@Param("slug") slug: string, @Headers("x-internal-service-token") service: string | undefined, @Headers("x-internal-context") context: string | undefined, @Headers("x-session-id") session: string | undefined) {
    authorizeInternalTool(service, context, session, slug);
    await this.sessions.assertActive(session!, slug);
    return this.restaurant.info(slug);
  }
  @Get("menu")
  async menuInfo(@Param("slug") slug: string, @Headers("x-internal-service-token") service: string | undefined, @Headers("x-internal-context") context: string | undefined, @Headers("x-session-id") session: string | undefined) {
    authorizeInternalTool(service, context, session, slug);
    await this.sessions.assertActive(session!, slug);
    return this.menu.publicList(slug);
  }
  @Get("availability")
  async availabilityInfo(@Param("slug") slug: string, @Query() query: Record<string, string>, @Headers("x-internal-service-token") service: string | undefined, @Headers("x-internal-context") context: string | undefined, @Headers("x-session-id") session: string | undefined) {
    authorizeInternalTool(service, context, session, slug);
    await this.sessions.assertActive(session!, slug);
    return this.availability.check(slug, new URLSearchParams(query));
  }
  @Post("reservations/create")
  @HttpCode(200)
  async createReservation(@Param("slug") slug: string, @Body() input: unknown, @Headers("x-internal-service-token") service: string | undefined, @Headers("x-internal-context") context: string | undefined, @Headers("x-session-id") session: string | undefined, @Res({ passthrough: true }) response: { setHeader(name: string, value: string): void }) {
    authorizeInternalTool(service, context, session, slug);
    response.setHeader("Cache-Control", "no-store");
    await this.sessions.assertActive(session!, slug);
    if (!input || typeof input !== "object" || Array.isArray(input) || Object.keys(input).sort().join() !== "creatorToken,idempotencyKey,nonce,reservation") throw new ForbiddenException();
    const body = input as { creatorToken?: unknown; idempotencyKey?: unknown; nonce?: unknown; reservation?: unknown };
    if (typeof body.idempotencyKey !== "string" || !/^[A-Za-z0-9_-]{16,128}$/.test(body.idempotencyKey) || typeof body.creatorToken !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(body.creatorToken) || typeof body.nonce !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(body.nonce)) throw new ForbiddenException();
    await this.reservations.session(slug, body.creatorToken);
    const creatorToken = body.creatorToken;
    const receipt = await this.reservations.create(slug, creatorToken, { reservation: body.reservation, nonce: body.nonce }, body.idempotencyKey, "chatbot");
    const management = await this.reservations.managementSession(slug, creatorToken, body.idempotencyKey);
    if (!management.token) throw new ForbiddenException();
    return { data: receipt, creatorToken, managementToken: management.token, idempotencyKey: body.idempotencyKey };
  }
}

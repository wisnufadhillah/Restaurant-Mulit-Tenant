import { BadRequestException, Body, Controller, Get, HttpCode, Param, Post, Query, Req, Res } from "@nestjs/common";
import { StaffController, StaffRequest, StaffResponse, cookieToken } from "../auth/staff.controller";
import { StaffService } from "../auth/staff.service";
import { StaffOrdersService } from "./staff-orders.service";

@Controller("staff/tenants/:slug/orders")
export class StaffOrdersController {
  constructor(private readonly orders: StaffOrdersService, private readonly staff: StaffService) {}
  private actor(slug: string, request: StaffRequest, response: StaffResponse, mutation = false) {
    new StaffController(this.staff).prepare(request, response, mutation);
    return this.staff.authenticate(cookieToken(request), slug, ["owner", "staff"]);
  }
  @Get()
  async list(@Param("slug") slug: string, @Query() query: Record<string, unknown>, @Req() request: StaffRequest, @Res({ passthrough: true }) response: StaffResponse) {
    const actor = await this.actor(slug, request, response);
    return this.orders.list(actor.tenantId, query);
  }
  @Get(":id")
  async detail(@Param("slug") slug: string, @Param("id") id: string, @Req() request: StaffRequest, @Res({ passthrough: true }) response: StaffResponse) {
    const actor = await this.actor(slug, request, response);
    return this.orders.detail(actor.tenantId, id);
  }
  @Post(":id/transitions")
  @HttpCode(200)
  async transition(@Param("slug") slug: string, @Param("id") id: string, @Body() body: unknown, @Req() request: StaffRequest, @Res({ passthrough: true }) response: StaffResponse) {
    const actor = await this.actor(slug, request, response, true);
    if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).join() !== "to" || request.headers["content-type"]?.toString().split(";")[0].trim().toLowerCase() !== "application/json") throw new BadRequestException();
    const to = (body as { to?: unknown }).to;
    if (typeof to !== "string" || !["preparing", "ready", "completed"].includes(to)) throw new BadRequestException();
    return this.orders.transition(actor.tenantId, id, to);
  }
}

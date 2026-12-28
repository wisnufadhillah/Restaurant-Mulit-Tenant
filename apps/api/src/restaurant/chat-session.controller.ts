import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Post, Req, Res } from "@nestjs/common";
import { ChatSessionsService } from "./chat-sessions.service";
import { RestaurantService } from "./restaurant.service";
import { StaffController, StaffRequest, StaffResponse } from "../auth/staff.controller";
import { StaffService } from "../auth/staff.service";
import { ForbiddenException } from "@nestjs/common";

const COOKIE = "restaurant_chat";
export function chatCookie(request: StaffRequest) {
  const header = request.headers.cookie;
  if (typeof header !== "string" || header.length > 8192) return "";
  const matches = header.split(";").map(part => part.trim()).filter(part => part.startsWith(`${COOKIE}=`));
  return matches.length === 1 ? matches[0].slice(COOKIE.length + 1) : "";
}
@Controller("chat/session")
export class ChatSessionController {
  constructor(private readonly sessions: ChatSessionsService, private readonly restaurant: RestaurantService) {}
  private prepare(request: StaffRequest, response: StaffResponse, mutation: boolean) {
    new StaffController({} as StaffService).prepare(request, response, mutation);
  }
  @Post()
  @HttpCode(200)
  async create(@Body() input: unknown, @Req() request: StaffRequest, @Res({ passthrough: true }) response: StaffResponse) {
    this.prepare(request, response, true);
    if (!input || typeof input !== "object" || Array.isArray(input) || Object.keys(input).join() !== "tenantSlug" || typeof (input as Record<string, unknown>).tenantSlug !== "string") throw new BadRequestException();
    const slug = (input as { tenantSlug: string }).tenantSlug;
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 80) throw new BadRequestException();
    const profile = await this.restaurant.info(slug);
    if (profile.data.outlets.length !== 1) throw new ForbiddenException();
    const existing = chatCookie(request);
    let session;
    if (existing) {
      try { session = await this.sessions.read(existing, slug); }
      catch (error) { if (!(error instanceof ForbiddenException)) throw error; }
    }
    if (!session) {
      session = await this.sessions.create(slug);
      response.setHeader("Set-Cookie", `${COOKIE}=${session.token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=86400${process.env.NODE_ENV === "production" ? "; Secure" : ""}`);
    }
    return { data: { id: session.id, expiresAt: session.expiresAt } };
  }
  @Get()
  async read(@Req() request: StaffRequest, @Res({ passthrough: true }) response: StaffResponse) {
    this.prepare(request, response, false);
    const token = chatCookie(request), owner = await this.sessions.readForOrders(token);
    const session = await this.sessions.read(token, owner.slug);
    return { data: { id: session.id, expiresAt: session.expiresAt } };
  }
  @Delete()
  @HttpCode(204)
  async revoke(@Req() request: StaffRequest, @Res({ passthrough: true }) response: StaffResponse) {
    this.prepare(request, response, true);
    const token = chatCookie(request), owner = token ? await this.sessions.readForOrders(token).catch(() => null) : null;
    if (token) {
      try { if (owner) await this.sessions.revoke(token, owner.slug); }
      catch (error) { if (!(error instanceof ForbiddenException)) throw error; }
    }
    response.setHeader("Set-Cookie", `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${process.env.NODE_ENV === "production" ? "; Secure" : ""}`);
  }
}

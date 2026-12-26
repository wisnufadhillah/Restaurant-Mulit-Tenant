import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query, Req, Res, BadRequestException } from "@nestjs/common";
import { cookieToken, StaffController, StaffRequest, StaffResponse } from "../auth/staff.controller";
import { StaffService } from "../auth/staff.service";
import { KnowledgeManagementRepository } from "./knowledge-management.repository";

@Controller("staff/tenants/:slug/knowledge")
export class KnowledgeManagementController {
  constructor(private readonly staff: StaffService, private readonly knowledge: KnowledgeManagementRepository) {}
  private async owner(slug: string, request: StaffRequest, response: StaffResponse, mutation = true) {
    new StaffController(this.staff).prepare(request, response, mutation);
    if (mutation && request.headers["content-type"]?.toString().split(";")[0].trim().toLowerCase() !== "application/json") throw new BadRequestException();
    return this.staff.authenticate(cookieToken(request), slug, ["owner"]);
  }

  @Get("documents")
  async list(@Param("slug") slug: string, @Query("page") rawPage: string | undefined, @Req() request: StaffRequest, @Res({ passthrough: true }) response: StaffResponse) {
    const actor = await this.owner(slug, request, response, false);
    const page = rawPage === undefined ? 1 : Number(rawPage);
    if (!Number.isSafeInteger(page) || page < 1 || page > 100000) throw new BadRequestException();
    return { data: await this.knowledge.list(actor.tenantId, page) };
  }

  @Get("documents/:documentId")
  async read(@Param("slug") slug: string, @Param("documentId") documentId: string, @Req() request: StaffRequest, @Res({ passthrough: true }) response: StaffResponse) {
    const actor = await this.owner(slug, request, response, false);
    return { data: await this.knowledge.read(actor.tenantId, documentId) };
  }

  @Post("documents")
  async draft(@Param("slug") slug: string, @Body() body: unknown, @Req() request: StaffRequest, @Res({ passthrough: true }) response: StaffResponse) {
    const actor = await this.owner(slug, request, response);
    return { data: await this.knowledge.createDraft(actor.tenantId, actor.id, body) };
  }
  @Post("documents/:documentId/revisions/:revision/approve")
  async approve(@Param("slug") slug: string, @Param("documentId") documentId: string, @Param("revision") revision: string, @Body() body: unknown, @Req() request: StaffRequest, @Res({ passthrough: true }) response: StaffResponse) {
    const actor = await this.owner(slug, request, response);
    const input = body && typeof body === "object" && !Array.isArray(body) ? body as Record<string, unknown> : {};
    if (Object.keys(input).join() !== "reference") throw new BadRequestException();
    return { data: await this.knowledge.approve(actor.tenantId, documentId, Number(revision), actor, input.reference) };
  }
  @Post("documents/:documentId/revisions/:revision/publish")
  async publish(@Param("slug") slug: string, @Param("documentId") documentId: string, @Param("revision") revision: string, @Req() request: StaffRequest, @Res({ passthrough: true }) response: StaffResponse) {
    const actor = await this.owner(slug, request, response);
    return { data: await this.knowledge.publish(actor.tenantId, documentId, Number(revision), actor.id) };
  }
  @Post("documents/:documentId/revisions/:revision/rollback")
  async rollback(@Param("slug") slug: string, @Param("documentId") documentId: string, @Param("revision") revision: string, @Req() request: StaffRequest, @Res({ passthrough: true }) response: StaffResponse) {
    const actor = await this.owner(slug, request, response);
    return { data: await this.knowledge.rollback(actor.tenantId, documentId, Number(revision), actor.id) };
  }
  @Delete("documents/:documentId")
  @HttpCode(200)
  async unpublish(@Param("slug") slug: string, @Param("documentId") documentId: string, @Req() request: StaffRequest, @Res({ passthrough: true }) response: StaffResponse) {
    const actor = await this.owner(slug, request, response);
    return { data: await this.knowledge.unpublish(actor.tenantId, documentId, actor.id) };
  }
}

import { NextRequest } from "next/server";
import { getClientMetadata, parseJsonBody } from "@/lib/http/request";
import { created, ok, withErrorHandling } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/guards";
import { parseBigIntId } from "@/validators/users-staff";
import { createMemberNoteSchema } from "@/validators/members";
import { createMemberNote, listMemberNotes } from "@/services/members.service";

export const GET = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requireAuth(request);
    const { id } = await context.params;
    const memberId = parseBigIntId(id, "member ID");
    const notes = await listMemberNotes(memberId, auth);
    return ok({ notes }, "Member notes retrieved");
  }
);

export const POST = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requireAuth(request);
    const { id } = await context.params;
    const memberId = parseBigIntId(id, "member ID");
    const body = await parseJsonBody(request, createMemberNoteSchema);
    const meta = getClientMetadata(request);
    const note = await createMemberNote(memberId, body, auth, meta);
    return created({ note }, "Member note added");
  }
);

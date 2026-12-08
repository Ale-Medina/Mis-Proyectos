import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { badRequest, requirePerson } from "@/lib/api-helpers";
import { dayKeyToDate, dateToDayKey, nowDayKey } from "@/lib/dates";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requirePerson();
  if ("error" in auth) return auth.error;
  const url = new URL(request.url);
  const limit = Number(url.searchParams.get("limit") ?? "20");
  const personId = url.searchParams.get("personId") ?? undefined;
  const logs = await prisma.personalActivityLog.findMany({
    where: personId ? { personId } : undefined,
    include: { person: { select: { name: true } } },
    orderBy: { date: "desc" },
    take: limit,
  });
  return NextResponse.json({
    logs: logs.map((l) => ({
      id: l.id,
      date: dateToDayKey(l.date),
      personId: l.personId,
      personName: l.person.name,
      kind: l.kind,
      description: l.description,
      durationMinutes: l.durationMinutes,
      notes: l.notes,
    })),
  });
}

const schema = z.object({
  date: z.string().optional(),
  kind: z.enum(["ACTIVITY", "MISSED"]).optional(),
  description: z.string().optional(),
  durationMinutes: z.number().int().positive().optional(),
  notes: z.string().optional(),
});

export async function POST(request: Request) {
  const auth = await requirePerson();
  if ("error" in auth) return auth.error;
  const body = await request.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return badRequest("Datos inválidos");

  const log = await prisma.personalActivityLog.create({
    data: {
      personId: auth.person.id,
      date: dayKeyToDate(parsed.data.date ?? nowDayKey()),
      kind: parsed.data.kind ?? "ACTIVITY",
      description: parsed.data.description,
      durationMinutes: parsed.data.durationMinutes,
      notes: parsed.data.notes,
    },
  });
  return NextResponse.json({ ok: true, id: log.id });
}

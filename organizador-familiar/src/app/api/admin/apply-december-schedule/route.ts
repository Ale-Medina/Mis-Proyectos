import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePerson } from "@/lib/api-helpers";

export const dynamic = "force-dynamic";

/**
 * Aplica el cambio de distribución de trabajo protegido/almuerzo de
 * diciembre 2026: Ale pasa a lunes/miércoles/viernes, Helu a
 * martes/jueves/sábado (antes era al revés). No toca nada más: ni
 * rotaciones semanales/diarias/mensuales, ni historial, ni usuarios.
 *
 * Se usa `update: {}` en el seed para WeekdayResponsibility a propósito
 * (para no pisar cambios manuales en cada deploy), así que este cambio
 * puntual se aplica acá, una sola vez, de forma explícita.
 */
export async function POST() {
  const auth = await requirePerson();
  if ("error" in auth) return auth.error;

  const persons = await prisma.person.findMany({ select: { id: true, name: true } });
  const heluId = persons.find((p) => p.name === "Helu")?.id;
  const aleId = persons.find((p) => p.name === "Ale")?.id;
  if (!heluId || !aleId) {
    return NextResponse.json({ error: "No se encontraron los perfiles Helu/Ale" }, { status: 500 });
  }

  const weekdayMap: Record<number, string | null> = {
    0: null,
    1: aleId,
    2: heluId,
    3: aleId,
    4: heluId,
    5: aleId,
    6: heluId,
  };

  let updated = 0;
  for (const kind of ["WORK_BLOCK", "LUNCH"] as const) {
    for (let day = 0; day <= 6; day++) {
      await prisma.weekdayResponsibility.upsert({
        where: { kind_dayOfWeek: { kind, dayOfWeek: day } },
        update: { personId: weekdayMap[day] },
        create: { kind, dayOfWeek: day, personId: weekdayMap[day] },
      });
      updated++;
    }
  }

  return NextResponse.json({ ok: true, rowsUpdated: updated });
}

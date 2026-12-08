import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePerson } from "@/lib/api-helpers";
import { today } from "@/lib/dates";

export const dynamic = "force-dynamic";

/**
 * Reinicia el ciclo de rotaciones para que arranque hoy: mueve la fecha
 * ancla del sistema y de cada plantilla rotativa a la fecha actual, y borra
 * las instancias de tareas ya generadas (para que no queden pendientes
 * "viejas" con asignaciones calculadas contra el ancla anterior).
 *
 * Pensada para usarse una sola vez bajo pedido explícito ("que empiece
 * desde hoy"), no para correr automáticamente en cada deploy.
 */
export async function POST() {
  const auth = await requirePerson();
  if ("error" in auth) return auth.error;

  const startDate = today();

  const [, templatesUpdated, instancesDeleted] = await prisma.$transaction([
    prisma.settings.update({
      where: { id: 1 },
      data: { systemStartDate: startDate },
    }),
    prisma.taskTemplate.updateMany({
      where: { rotationAnchorDate: { not: null } },
      data: { rotationAnchorDate: startDate },
    }),
    prisma.taskInstance.deleteMany({}),
  ]);

  return NextResponse.json({
    ok: true,
    systemStartDate: startDate.toISOString().slice(0, 10),
    templatesUpdated: templatesUpdated.count,
    instancesDeleted: instancesDeleted.count,
  });
}

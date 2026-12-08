import { prisma } from "./prisma";
import { ensureInstancesInRange } from "./instances";
import type { BalanceGroup } from "@prisma/client";

export type PersonBalance = {
  estimatedMinutes: number;
  actualMinutes: number;
  tasksDone: number;
  tasksTotal: number;
};

export type BalanceResult = {
  byGroup: Record<BalanceGroup, Record<string, PersonBalance>>;
  night: {
    nights: number;
    attendedCount: Record<string, number>;
    restQuality: Record<string, { GOOD: number; REGULAR: number; BAD: number }>;
  };
  // Actividades personales espontáneas (sin horario fijo, ej. ejercicio de
  // Helu durante la siesta). Separado de byGroup.PERSONAL (que son los
  // bloques con horario reservado, ej. CrossFit) para no mezclar "tiempo
  // personal protegido" con "tiempo personal espontáneo".
  personalActivity: Record<string, { minutes: number; sessions: number; missed: number }>;
  // Descanso y recuperación: oportunidad de descanso (minutos en que Ale
  // asumió el cuidado) vs. descanso realmente conseguido por Helu. No es lo
  // mismo una cosa que la otra, y ninguna de las dos es "tiempo libre".
  rest: {
    sessions: number;
    opportunityMinutes: number;
    restMinutes: number;
  };
};

function emptyPersonBalance(): PersonBalance {
  return { estimatedMinutes: 0, actualMinutes: 0, tasksDone: 0, tasksTotal: 0 };
}

export async function computeBalance(from: Date, to: Date): Promise<BalanceResult> {
  await ensureInstancesInRange(from, to);

  const persons = await prisma.person.findMany({ select: { id: true, name: true } });
  const groups: BalanceGroup[] = ["WORK", "HOUSEHOLD", "CHILDCARE", "NIGHT", "PERSONAL"];

  const byGroup: BalanceResult["byGroup"] = {} as BalanceResult["byGroup"];
  for (const g of groups) {
    byGroup[g] = {};
    for (const p of persons) byGroup[g][p.id] = emptyPersonBalance();
  }

  const instances = await prisma.taskInstance.findMany({
    where: { date: { gte: from, lte: to } },
    include: { template: { include: { category: true } } },
  });

  for (const instance of instances) {
    const group = instance.template.category.balanceGroup;
    const duration = instance.template.durationMinutes;
    const isDone = instance.status === "DONE";
    const actual = isDone ? instance.actualMinutes ?? duration : 0;

    const targets = instance.template.isShared
      ? persons.map((p) => p.id)
      : instance.assignedPersonId
        ? [instance.assignedPersonId]
        : [];

    for (const personId of targets) {
      const bucket = byGroup[group][personId];
      if (!bucket) continue;
      bucket.estimatedMinutes += duration;
      bucket.actualMinutes += actual;
      bucket.tasksTotal += 1;
      if (isDone) bucket.tasksDone += 1;
    }
  }

  const nightLogs = await prisma.nightLog.findMany({
    where: { date: { gte: from, lte: to } },
  });
  const attendedCount: Record<string, number> = {};
  const restQuality: Record<string, { GOOD: number; REGULAR: number; BAD: number }> = {};
  for (const p of persons) {
    attendedCount[p.id] = 0;
    restQuality[p.id] = { GOOD: 0, REGULAR: 0, BAD: 0 };
  }
  for (const log of nightLogs) {
    if (log.attendedById && attendedCount[log.attendedById] !== undefined) {
      attendedCount[log.attendedById] += 1;
    }
    const heluP = persons.find((p) => p.name === "Helu");
    const aleP = persons.find((p) => p.name === "Ale");
    if (heluP && log.restHelu) restQuality[heluP.id][log.restHelu] += 1;
    if (aleP && log.restAle) restQuality[aleP.id][log.restAle] += 1;
  }

  const activityLogs = await prisma.personalActivityLog.findMany({
    where: { date: { gte: from, lte: to } },
  });
  const personalActivity: BalanceResult["personalActivity"] = {};
  for (const p of persons) personalActivity[p.id] = { minutes: 0, sessions: 0, missed: 0 };
  for (const log of activityLogs) {
    const bucket = personalActivity[log.personId];
    if (!bucket) continue;
    if (log.kind === "MISSED") {
      bucket.missed += 1;
    } else {
      bucket.sessions += 1;
      bucket.minutes += log.durationMinutes ?? 0;
    }
  }

  const restLogs = await prisma.compensatoryRestLog.findMany({
    where: { date: { gte: from, lte: to } },
  });
  const rest = restLogs.reduce(
    (acc, log) => ({
      sessions: acc.sessions + 1,
      opportunityMinutes: acc.opportunityMinutes + (log.careMinutesByAle ?? 0),
      restMinutes: acc.restMinutes + (log.restMinutesForHelu ?? 0),
    }),
    { sessions: 0, opportunityMinutes: 0, restMinutes: 0 },
  );

  return {
    byGroup,
    night: { nights: nightLogs.length, attendedCount, restQuality },
    personalActivity,
    rest,
  };
}

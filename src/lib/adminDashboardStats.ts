import { z } from "zod";

export const dashboardPeriods = [7, 30, 90] as const;
export type DashboardPeriod = (typeof dashboardPeriods)[number];

const count = z.number().int().nonnegative();
const calendarDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const adminDashboardStatsSchema = z.object({
  enabledClients: count,
  disabledClients: count,
  commercialClients: count,
  clientsWithUsage: count,
  calculationsInPeriod: count,
  accessByPlan: z.array(z.object({
    code: z.string(),
    label: z.string(),
    clients: count,
  })),
  series: z.array(z.object({
    startDate: calendarDate,
    count,
  })),
  recentCalculations: z.array(z.object({
    id: z.string().uuid(),
    client: z.string(),
    date: calendarDate,
    status: z.string().nullable(),
    createdAt: z.string().datetime({ offset: true }),
  })),
});

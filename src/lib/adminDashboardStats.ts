import { z } from "zod";

export const dashboardPeriods = [7, 30, 90] as const;
export type DashboardPeriod = (typeof dashboardPeriods)[number];

const count = z.number().int().nonnegative();
const calendarDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const instant = z.string().datetime({ offset: true });

export const adminDashboardStatsSchema = z.object({
  enabledClients: count,
  disabledClients: count,
  commercialClients: count,
  clientsWithUsage: count,
  usageAsOf: instant,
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
    createdAt: instant,
  })),
});

export const adminDashboardUsageClientsSchema = z.object({
  page: count.positive(),
  pageSize: count.positive(),
  totalClients: count,
  clients: z.array(z.object({
    userId: z.string().uuid(),
    label: z.string(),
    name: z.string().nullable(),
    conferenceCount: count.positive(),
    lastConferenceAt: instant,
  })),
});

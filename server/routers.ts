import { z } from "zod";
import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, protectedProcedure, router } from "./_core/trpc";
import {
  getTqConfig,
  upsertTqConfig,
  getIndicators,
  getIndicatorById,
  createIndicator,
  updateIndicator,
  deleteIndicator,
  getSignalRecords,
  createSignalRecord,
  getEmailConfig,
  upsertEmailConfig,
  getKlineCache,
  batchInsertKlines,
} from "./db";
import { parseTdxIndicator, generateSignalDetectionCode } from "./tdxParser";
import { sendAlertEmail, testEmailConnection } from "./emailAlert";
import { tqService, BOND_FUTURES_CONTRACTS } from "./tqService";

// ── Auth Router ────────────────────────────────────────────────────────────

const authRouter = router({
  me: publicProcedure.query(opts => opts.ctx.user),
  logout: publicProcedure.mutation(({ ctx }) => {
    const cookieOptions = getSessionCookieOptions(ctx.req);
    ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
    return { success: true } as const;
  }),
});

// ── TQ Config Router ───────────────────────────────────────────────────────

const tqRouter = router({
  getConfig: protectedProcedure.query(async ({ ctx }) => {
    const config = await getTqConfig(ctx.user.id);
    if (!config) return null;
    // 不返回密码明文
    return {
      ...config,
      tqPassword: config.tqPassword ? "••••••••" : null,
    };
  }),

  saveConfig: protectedProcedure
    .input(z.object({
      tqUsername: z.string().optional(),
      tqPassword: z.string().optional(),
      subscribedContracts: z.array(z.string()).optional(),
      klinePeriod: z.number().optional(),
      isEnabled: z.boolean().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      await upsertTqConfig(ctx.user.id, {
        tqUsername: input.tqUsername,
        tqPassword: input.tqPassword,
        subscribedContracts: input.subscribedContracts,
        klinePeriod: input.klinePeriod,
        isEnabled: input.isEnabled,
      });
      return { success: true };
    }),

  startService: protectedProcedure
    .input(z.object({
      contracts: z.array(z.string()).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const config = await getTqConfig(ctx.user.id);
      const contracts = input.contracts || (config?.subscribedContracts as string[]) || [];
      const result = await tqService.start(
        config?.tqUsername || "",
        config?.tqPassword || "",
        contracts
      );
      return result;
    }),

  stopService: protectedProcedure.mutation(async () => {
    tqService.stop();
    return { success: true };
  }),

  getServiceStatus: publicProcedure.query(() => {
    return tqService.getStatus();
  }),

  getContracts: publicProcedure.query(() => {
    return Object.entries(BOND_FUTURES_CONTRACTS).map(([code, info]) => ({
      code,
      ...info,
    }));
  }),

  // 获取K线数据（优先从缓存，否则用模拟数据）
  getKlines: publicProcedure
    .input(z.object({
      contract: z.string(),
      period: z.number().default(60),
      limit: z.number().default(200),
    }))
    .query(async ({ input }) => {
      const cached = await getKlineCache(input.contract, input.period, input.limit);
      if (cached.length > 0) {
        return cached.map(k => ({
          datetime: Number(k.datetime),
          open: k.open || 0,
          high: k.high || 0,
          low: k.low || 0,
          close: k.close || 0,
          volume: k.volume || 0,
          openInterest: k.openInterest || 0,
        })).sort((a, b) => a.datetime - b.datetime);
      }
      // 返回模拟数据
      return tqService.generateMockKlines(input.contract, input.period, input.limit);
    }),

  // 获取实时行情
  getQuotes: publicProcedure.query(() => {
    return tqService.getMockQuotes();
  }),
});

// ── Indicator Router ───────────────────────────────────────────────────────

const indicatorRouter = router({
  list: protectedProcedure.query(async ({ ctx }) => {
    return getIndicators(ctx.user.id);
  }),

  getById: protectedProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      return getIndicatorById(input.id);
    }),

  create: protectedProcedure
    .input(z.object({
      name: z.string().min(1),
      description: z.string().optional(),
      tdxCode: z.string().min(1),
      appliedContracts: z.array(z.string()).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      // 立即尝试转换
      const parseResult = parseTdxIndicator(input.tdxCode, input.name);
      const id = await createIndicator({
        userId: ctx.user.id,
        name: input.name,
        description: input.description,
        tdxCode: input.tdxCode,
        pythonCode: parseResult.success ? parseResult.pythonCode : null,
        convertStatus: parseResult.success ? "success" : "error",
        convertError: parseResult.error,
        appliedContracts: input.appliedContracts,
        isActive: true,
      });
      return { id, parseResult };
    }),

  update: protectedProcedure
    .input(z.object({
      id: z.number(),
      name: z.string().optional(),
      description: z.string().optional(),
      tdxCode: z.string().optional(),
      appliedContracts: z.array(z.string()).optional(),
      isActive: z.boolean().optional(),
    }))
    .mutation(async ({ input }) => {
      const updates: Record<string, unknown> = {};
      if (input.name !== undefined) updates.name = input.name;
      if (input.description !== undefined) updates.description = input.description;
      if (input.appliedContracts !== undefined) updates.appliedContracts = input.appliedContracts;
      if (input.isActive !== undefined) updates.isActive = input.isActive;

      if (input.tdxCode !== undefined) {
        const indicator = await getIndicatorById(input.id);
        const name = input.name || indicator?.name || "INDICATOR";
        const parseResult = parseTdxIndicator(input.tdxCode, name);
        updates.tdxCode = input.tdxCode;
        updates.pythonCode = parseResult.success ? parseResult.pythonCode : null;
        updates.convertStatus = parseResult.success ? "success" : "error";
        updates.convertError = parseResult.error;
      }

      await updateIndicator(input.id, updates as any);
      return { success: true };
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      await deleteIndicator(input.id);
      return { success: true };
    }),

  // 实时转换预览（不保存）
  convertPreview: publicProcedure
    .input(z.object({
      tdxCode: z.string(),
      name: z.string().default("PREVIEW"),
    }))
    .mutation(({ input }) => {
      return parseTdxIndicator(input.tdxCode, input.name);
    }),
});

// ── Signal Router ──────────────────────────────────────────────────────────

const signalRouter = router({
  list: protectedProcedure
    .input(z.object({ limit: z.number().default(100) }))
    .query(async ({ ctx, input }) => {
      return getSignalRecords(ctx.user.id, input.limit);
    }),

  create: protectedProcedure
    .input(z.object({
      indicatorId: z.number().optional(),
      indicatorName: z.string(),
      contract: z.string(),
      signalType: z.enum(["buy", "sell", "alert"]),
      price: z.number().optional(),
      signalValue: z.number().optional(),
      description: z.string().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const id = await createSignalRecord({
        userId: ctx.user.id,
        ...input,
        triggeredAt: new Date(),
      });

      // 尝试发送邮件
      const emailConfig = await getEmailConfig(ctx.user.id);
      if (emailConfig?.isEnabled) {
        const emailResult = await sendAlertEmail(emailConfig, {
          contract: input.contract,
          indicatorName: input.indicatorName,
          signalType: input.signalType,
          price: input.price,
          signalValue: input.signalValue,
          description: input.description,
          triggeredAt: new Date(),
        });
        if (emailResult.success) {
          // markSignalEmailSent(id);
        }
      }

      return { id };
    }),

  // 手动触发测试信号（用于验证邮件）
  testSignal: protectedProcedure
    .input(z.object({
      contract: z.string(),
      signalType: z.enum(["buy", "sell", "alert"]),
    }))
    .mutation(async ({ ctx, input }) => {
      const emailConfig = await getEmailConfig(ctx.user.id);
      if (!emailConfig) {
        return { success: false, error: "未配置邮件" };
      }
      const result = await sendAlertEmail(emailConfig, {
        contract: input.contract,
        indicatorName: "测试信号",
        signalType: input.signalType,
        price: 103.5,
        signalValue: 1.0,
        description: "这是一封测试报警邮件，用于验证邮件配置是否正确。",
        triggeredAt: new Date(),
      });
      return result;
    }),
});

// ── Email Router ───────────────────────────────────────────────────────────

const emailRouter = router({
  getConfig: protectedProcedure.query(async ({ ctx }) => {
    const config = await getEmailConfig(ctx.user.id);
    if (!config) return null;
    return {
      ...config,
      smtpPassword: config.smtpPassword ? "••••••••" : null,
    };
  }),

  saveConfig: protectedProcedure
    .input(z.object({
      smtpHost: z.string().optional(),
      smtpPort: z.number().optional(),
      smtpSecure: z.boolean().optional(),
      smtpUser: z.string().optional(),
      smtpPassword: z.string().optional(),
      fromEmail: z.string().optional(),
      toEmails: z.array(z.string()).optional(),
      isEnabled: z.boolean().optional(),
      cooldownMinutes: z.number().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      await upsertEmailConfig(ctx.user.id, input);
      return { success: true };
    }),

  testConnection: protectedProcedure
    .input(z.object({
      smtpHost: z.string(),
      smtpPort: z.number().optional(),
      smtpSecure: z.boolean().optional(),
      smtpUser: z.string(),
      smtpPassword: z.string(),
    }))
    .mutation(async ({ input }) => {
      return testEmailConnection(input);
    }),

  sendTest: protectedProcedure
    .input(z.object({ contract: z.string().default("KQ.m@CFFEX.T") }))
    .mutation(async ({ ctx, input }) => {
      const config = await getEmailConfig(ctx.user.id);
      if (!config) return { success: false, error: "未找到邮件配置" };
      return sendAlertEmail(config, {
        contract: input.contract,
        indicatorName: "系统测试",
        signalType: "alert",
        price: 103.5,
        description: "这是一封测试邮件，验证您的邮件报警配置是否正常工作。",
        triggeredAt: new Date(),
      });
    }),
});

// ── App Router ─────────────────────────────────────────────────────────────

export const appRouter = router({
  system: systemRouter,
  auth: authRouter,
  tq: tqRouter,
  indicator: indicatorRouter,
  signal: signalRouter,
  email: emailRouter,
});

export type AppRouter = typeof appRouter;

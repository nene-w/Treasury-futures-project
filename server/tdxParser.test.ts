import { describe, it, expect } from "vitest";
import { parseTdxIndicator, generateSignalDetectionCode } from "./tdxParser";

describe("parseTdxIndicator", () => {
  it("should parse a simple MA indicator", () => {
    const tdxCode = `
MA5:=MA(CLOSE,5);
MA10:=MA(CLOSE,10);
BUY:=CROSS(MA5,MA10);
SELL:=CROSS(MA10,MA5);
`;
    const result = parseTdxIndicator(tdxCode, "MA_CROSS");
    expect(result.success).toBe(true);
    expect(result.pythonCode).toContain("def calculate_MA_CROSS");
    expect(result.pythonCode).toContain("tqsdk_ma");
    expect(result.pythonCode).toContain("tqsdk_cross");
    expect(result.signalVars).toContain("BUY");
    expect(result.signalVars).toContain("SELL");
  });

  it("should parse MACD indicator", () => {
    const tdxCode = `
SHORT:=12;
LONG:=26;
MID:=9;
DIF:=EMA(CLOSE,SHORT)-EMA(CLOSE,LONG);
DEA:=EMA(DIF,MID);
MACD:=2*(DIF-DEA);
BUY:=CROSS(DIF,DEA);
SELL:=CROSS(DEA,DIF);
`;
    const result = parseTdxIndicator(tdxCode, "MACD");
    expect(result.success).toBe(true);
    expect(result.outputVars).toContain("DIF");
    expect(result.outputVars).toContain("DEA");
    expect(result.outputVars).toContain("MACD");
    expect(result.signalVars).toContain("BUY");
    expect(result.signalVars).toContain("SELL");
    expect(result.pythonCode).toContain("tqsdk_ema");
  });

  it("should parse KDJ indicator", () => {
    const tdxCode = `
N:=9;
M1:=3;
M2:=3;
RSV:=(CLOSE-LLV(LOW,N))/(HHV(HIGH,N)-LLV(LOW,N))*100;
K:=SMA(RSV,M1,1);
D:=SMA(K,M2,1);
J:=3*K-2*D;
`;
    const result = parseTdxIndicator(tdxCode, "KDJ");
    expect(result.success).toBe(true);
    expect(result.outputVars).toContain("RSV");
    expect(result.outputVars).toContain("K");
    expect(result.outputVars).toContain("D");
    expect(result.outputVars).toContain("J");
    expect(result.pythonCode).toContain("tqsdk_llv");
    expect(result.pythonCode).toContain("tqsdk_hhv");
    expect(result.pythonCode).toContain("tqsdk_sma");
  });

  it("should parse Bollinger Bands indicator", () => {
    const tdxCode = `
N:=20;
M:=2;
MID:=MA(CLOSE,N);
UPPER:=MID+M*STD(CLOSE,N);
LOWER:=MID-M*STD(CLOSE,N);
BUY:=CLOSE<=LOWER;
SELL:=CLOSE>=UPPER;
`;
    const result = parseTdxIndicator(tdxCode, "BOLL");
    expect(result.success).toBe(true);
    expect(result.outputVars).toContain("MID");
    expect(result.outputVars).toContain("UPPER");
    expect(result.outputVars).toContain("LOWER");
    expect(result.pythonCode).toContain("tqsdk_std");
  });

  it("should replace OHLCV price variables correctly", () => {
    const tdxCode = `
RANGE:=HIGH-LOW;
BODY:=ABS(CLOSE-OPEN);
VOL_MA:=MA(VOL,5);
`;
    const result = parseTdxIndicator(tdxCode, "PRICE_TEST");
    expect(result.success).toBe(true);
    expect(result.pythonCode).toContain("klines['high']");
    expect(result.pythonCode).toContain("klines['low']");
    expect(result.pythonCode).toContain("klines['close']");
    expect(result.pythonCode).toContain("klines['open']");
    expect(result.pythonCode).toContain("klines['volume']");
  });

  it("should handle IF conditional expression", () => {
    const tdxCode = `
SIGNAL:=IF(CLOSE>MA(CLOSE,5),1,-1);
`;
    const result = parseTdxIndicator(tdxCode, "IF_TEST");
    expect(result.success).toBe(true);
    expect(result.pythonCode).toContain("tqsdk_if");
  });

  it("should handle REF function", () => {
    const tdxCode = `
PREV_CLOSE:=REF(CLOSE,1);
CHANGE:=CLOSE-PREV_CLOSE;
`;
    const result = parseTdxIndicator(tdxCode, "REF_TEST");
    expect(result.success).toBe(true);
    expect(result.pythonCode).toContain("tqsdk_ref");
  });

  it("should handle empty code gracefully", () => {
    const result = parseTdxIndicator("", "EMPTY");
    expect(result.success).toBe(true);
    expect(result.outputVars).toHaveLength(0);
    expect(result.signalVars).toHaveLength(0);
  });

  it("should handle comments and skip them", () => {
    const tdxCode = `
{这是注释}
MA5:=MA(CLOSE,5);
`;
    const result = parseTdxIndicator(tdxCode, "COMMENT_TEST");
    expect(result.success).toBe(true);
    expect(result.outputVars).toContain("MA5");
  });

  it("should generate signal detection code", () => {
    const code = generateSignalDetectionCode("calculate_MACD", ["BUY", "SELL"], ["DIF", "DEA", "MACD"]);
    expect(code).toContain("def detect_signals_calculate_MACD");
    expect(code).toContain("'BUY'");
    expect(code).toContain("'SELL'");
    expect(code).toContain("'buy'");
    expect(code).toContain("'sell'");
  });
});

import { trpc } from "@/lib/trpc";
import { useState, useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from "recharts";
import { useLocation } from "wouter";
import { RefreshCw } from "lucide-react";

const CONTRACTS = [
  { value: "KQ.m@CFFEX.T", label: "T主连 (10年期)" },
  { value: "KQ.m@CFFEX.TF", label: "TF主连 (5年期)" },
  { value: "KQ.m@CFFEX.TS", label: "TS主连 (2年期)" },
  { value: "KQ.m@CFFEX.TL", label: "TL主连 (30年期)" },
];

const PERIODS = [
  { value: "60", label: "1分钟" },
  { value: "300", label: "5分钟" },
  { value: "900", label: "15分钟" },
  { value: "1800", label: "30分钟" },
  { value: "3600", label: "1小时" },
  { value: "86400", label: "日线" },
];

// Custom K-line bar renderer
const CandlestickBar = (props: any) => {
  const { x, y, width, height, open, high, low, close, index } = props;
  if (!open || !close) return null;
  const isUp = close >= open;
  const color = isUp ? "#22c55e" : "#ef4444";
  const bodyTop = isUp ? y : y + height;
  const bodyHeight = Math.abs(height);
  const centerX = x + width / 2;

  return (
    <g key={`candle-${index}`}>
      {/* Wick */}
      <line x1={centerX} y1={props.highY} x2={centerX} y2={props.lowY} stroke={color} strokeWidth={1} />
      {/* Body */}
      <rect x={x + 1} y={bodyTop} width={width - 2} height={Math.max(bodyHeight, 1)} fill={color} stroke={color} strokeWidth={0.5} />
    </g>
  );
};

// Custom tooltip
const CustomTooltip = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null;
  const d = payload[0]?.payload;
  if (!d) return null;
  const isUp = d.close >= d.open;
  return (
    <div className="bg-card border border-border rounded-lg p-3 text-xs shadow-xl">
      <p className="text-muted-foreground mb-2">{new Date(d.datetime).toLocaleString("zh-CN")}</p>
      <div className="grid grid-cols-2 gap-x-4 gap-y-1">
        <span className="text-muted-foreground">开盘</span>
        <span className="font-mono">{d.open?.toFixed(3)}</span>
        <span className="text-muted-foreground">最高</span>
        <span className="font-mono text-green-400">{d.high?.toFixed(3)}</span>
        <span className="text-muted-foreground">最低</span>
        <span className="font-mono text-red-400">{d.low?.toFixed(3)}</span>
        <span className="text-muted-foreground">收盘</span>
        <span className={`font-mono font-bold ${isUp ? "text-green-400" : "text-red-400"}`}>{d.close?.toFixed(3)}</span>
        <span className="text-muted-foreground">成交量</span>
        <span className="font-mono">{d.volume?.toLocaleString()}</span>
      </div>
    </div>
  );
};

export default function KlineChart() {
  const [location] = useLocation();
  const urlContract = new URLSearchParams(location.split("?")[1] || "").get("contract");
  const [contract, setContract] = useState(urlContract || "KQ.m@CFFEX.T");
  const [period, setPeriod] = useState("60");
  const [showMA, setShowMA] = useState(true);

  const { data: klines, refetch, isFetching } = trpc.tq.getKlines.useQuery({
    contract,
    period: parseInt(period),
    limit: 200,
  }, { refetchInterval: parseInt(period) <= 300 ? 5000 : 30000 });

  // Calculate MA5, MA10, MA20
  const chartData = useMemo(() => {
    if (!klines) return [];
    return klines.map((bar, i) => {
      const slice5 = klines.slice(Math.max(0, i - 4), i + 1);
      const slice10 = klines.slice(Math.max(0, i - 9), i + 1);
      const slice20 = klines.slice(Math.max(0, i - 19), i + 1);
      const ma5 = slice5.reduce((s, b) => s + b.close, 0) / slice5.length;
      const ma10 = slice10.reduce((s, b) => s + b.close, 0) / slice10.length;
      const ma20 = slice20.reduce((s, b) => s + b.close, 0) / slice20.length;
      return {
        ...bar,
        ma5: parseFloat(ma5.toFixed(3)),
        ma10: parseFloat(ma10.toFixed(3)),
        ma20: parseFloat(ma20.toFixed(3)),
        // For recharts bar: use close-open range
        barRange: [Math.min(bar.open, bar.close), Math.max(bar.open, bar.close)],
        isUp: bar.close >= bar.open,
      };
    });
  }, [klines]);

  const lastBar = chartData[chartData.length - 1];
  const prevBar = chartData[chartData.length - 2];
  const priceChange = lastBar && prevBar ? lastBar.close - prevBar.close : 0;
  const isUp = priceChange >= 0;

  const priceMin = useMemo(() => {
    if (!chartData.length) return 0;
    return Math.min(...chartData.map(d => d.low)) * 0.9995;
  }, [chartData]);

  const priceMax = useMemo(() => {
    if (!chartData.length) return 0;
    return Math.max(...chartData.map(d => d.high)) * 1.0005;
  }, [chartData]);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">K线图表</h1>
          <p className="text-sm text-muted-foreground mt-1">国债期货主连合约行情走势</p>
        </div>
        <div className="flex items-center gap-2">
          <Select value={contract} onValueChange={setContract}>
            <SelectTrigger className="w-44 bg-card border-border">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CONTRACTS.map(c => (
                <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={period} onValueChange={setPeriod}>
            <SelectTrigger className="w-28 bg-card border-border">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PERIODS.map(p => (
                <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button variant="outline" size="icon" onClick={() => refetch()} disabled={isFetching} className="bg-card border-border">
            <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
          </Button>
        </div>
      </div>

      {/* Price Summary */}
      {lastBar && (
        <div className="flex items-center gap-6 p-4 bg-card rounded-lg border border-border">
          <div>
            <p className="text-xs text-muted-foreground">最新价</p>
            <p className={`text-2xl font-bold font-mono ${isUp ? "text-green-400" : "text-red-400"}`}>
              {lastBar.close.toFixed(3)}
            </p>
          </div>
          <div className="text-sm font-mono">
            <span className={isUp ? "text-green-400" : "text-red-400"}>
              {isUp ? "+" : ""}{priceChange.toFixed(3)}
            </span>
          </div>
          <div className="grid grid-cols-4 gap-6 text-xs ml-4">
            {[
              { label: "开盘", value: lastBar.open.toFixed(3) },
              { label: "最高", value: lastBar.high.toFixed(3), cls: "text-green-400" },
              { label: "最低", value: lastBar.low.toFixed(3), cls: "text-red-400" },
              { label: "成交量", value: lastBar.volume.toLocaleString() },
            ].map(item => (
              <div key={item.label}>
                <p className="text-muted-foreground">{item.label}</p>
                <p className={`font-mono font-medium ${item.cls || ""}`}>{item.value}</p>
              </div>
            ))}
          </div>
          <div className="ml-auto flex items-center gap-2">
            <Button
              variant={showMA ? "default" : "outline"}
              size="sm"
              className="text-xs h-7"
              onClick={() => setShowMA(!showMA)}
            >
              均线
            </Button>
          </div>
        </div>
      )}

      {/* K-line Chart */}
      <Card className="bg-card border-border">
        <CardHeader className="pb-2 pt-4 px-4">
          <CardTitle className="text-sm font-medium text-muted-foreground">
            {CONTRACTS.find(c => c.value === contract)?.label} · {PERIODS.find(p => p.value === period)?.label}
          </CardTitle>
        </CardHeader>
        <CardContent className="px-2 pb-4">
          <div style={{ height: 380 }}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="oklch(0.25 0.01 240)" vertical={false} />
                <XAxis
                  dataKey="datetime"
                  tickFormatter={(v) => {
                    const d = new Date(v);
                    return parseInt(period) >= 86400
                      ? `${d.getMonth() + 1}/${d.getDate()}`
                      : `${d.getHours().toString().padStart(2, "0")}:${d.getMinutes().toString().padStart(2, "0")}`;
                  }}
                  tick={{ fontSize: 11, fill: "oklch(0.55 0.01 240)" }}
                  axisLine={false}
                  tickLine={false}
                  interval="preserveStartEnd"
                />
                <YAxis
                  domain={[priceMin, priceMax]}
                  tick={{ fontSize: 11, fill: "oklch(0.55 0.01 240)" }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => v.toFixed(2)}
                  width={55}
                />
                <Tooltip content={<CustomTooltip />} />

                {/* Candlestick body using Bar with custom shape */}
                <Bar
                  dataKey="barRange"
                  fill="#22c55e"
                  shape={(props: any) => {
                    const { x, y, width, height, payload } = props;
                    if (!payload) return <g />;
                    const isUp = payload.close >= payload.open;
                    const color = isUp ? "#22c55e" : "#ef4444";
                    const allData = chartData;
                    const idx = allData.findIndex(d => d.datetime === payload.datetime);
                    const highY = y - (payload.high - Math.max(payload.open, payload.close)) * (height / (Math.max(payload.open, payload.close) - Math.min(payload.open, payload.close) || 0.001));
                    const lowY = y + height + (Math.min(payload.open, payload.close) - payload.low) * (height / (Math.max(payload.open, payload.close) - Math.min(payload.open, payload.close) || 0.001));
                    const cx = x + width / 2;
                    return (
                      <g>
                        <line x1={cx} y1={Math.min(highY, y)} x2={cx} y2={Math.max(lowY, y + height)} stroke={color} strokeWidth={1} />
                        <rect x={x + 1} y={y} width={Math.max(width - 2, 1)} height={Math.max(height, 1)} fill={color} />
                      </g>
                    );
                  }}
                />

                {/* Moving Averages */}
                {showMA && (
                  <>
                    <Line dataKey="ma5" stroke="#60a5fa" dot={false} strokeWidth={1} name="MA5" />
                    <Line dataKey="ma10" stroke="#f59e0b" dot={false} strokeWidth={1} name="MA10" />
                    <Line dataKey="ma20" stroke="#a78bfa" dot={false} strokeWidth={1} name="MA20" />
                  </>
                )}
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          {/* MA Legend */}
          {showMA && (
            <div className="flex items-center gap-4 mt-2 px-4 text-xs">
              <div className="flex items-center gap-1.5"><div className="w-3 h-0.5 bg-blue-400" /><span className="text-muted-foreground">MA5: <span className="text-blue-400 font-mono">{lastBar?.ma5?.toFixed(3)}</span></span></div>
              <div className="flex items-center gap-1.5"><div className="w-3 h-0.5 bg-amber-400" /><span className="text-muted-foreground">MA10: <span className="text-amber-400 font-mono">{lastBar?.ma10?.toFixed(3)}</span></span></div>
              <div className="flex items-center gap-1.5"><div className="w-3 h-0.5 bg-violet-400" /><span className="text-muted-foreground">MA20: <span className="text-violet-400 font-mono">{lastBar?.ma20?.toFixed(3)}</span></span></div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Volume Chart */}
      <Card className="bg-card border-border">
        <CardHeader className="pb-2 pt-3 px-4">
          <CardTitle className="text-xs font-medium text-muted-foreground">成交量</CardTitle>
        </CardHeader>
        <CardContent className="px-2 pb-3">
          <div style={{ height: 100 }}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartData} margin={{ top: 0, right: 10, left: 0, bottom: 0 }}>
                <XAxis dataKey="datetime" hide />
                <YAxis tick={{ fontSize: 10, fill: "oklch(0.55 0.01 240)" }} axisLine={false} tickLine={false} width={55} tickFormatter={(v) => v >= 10000 ? `${(v / 10000).toFixed(0)}万` : v.toString()} />
                <Bar
                  dataKey="volume"
                  fill="#3b82f6"
                  shape={(props: any) => {
                    const { x, y, width, height, payload } = props;
                    const color = payload?.isUp ? "#22c55e" : "#ef4444";
                    return <rect x={x + 0.5} y={y} width={Math.max(width - 1, 1)} height={height} fill={color} opacity={0.6} />;
                  }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

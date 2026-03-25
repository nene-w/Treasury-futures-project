import { trpc } from "@/lib/trpc";
import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TrendingUp, TrendingDown, Activity, Bell, BarChart2, Wifi, WifiOff } from "lucide-react";
import { useLocation } from "wouter";
import { io, Socket } from "socket.io-client";

interface QuoteData {
  contract: string;
  lastPrice: number;
  bidPrice: number;
  askPrice: number;
  volume: number;
  openInterest: number;
  datetime: string;
  change: number;
  changePercent: number;
}

const CONTRACT_LABELS: Record<string, { name: string; desc: string }> = {
  "KQ.m@CFFEX.T": { name: "T主连", desc: "10年期国债" },
  "KQ.m@CFFEX.TF": { name: "TF主连", desc: "5年期国债" },
  "KQ.m@CFFEX.TS": { name: "TS主连", desc: "2年期国债" },
  "KQ.m@CFFEX.TL": { name: "TL主连", desc: "30年期国债" },
};

export default function Dashboard() {
  const [, setLocation] = useLocation();
  const [quotes, setQuotes] = useState<QuoteData[]>([]);
  const [connected, setConnected] = useState(false);
  const [socket, setSocket] = useState<Socket | null>(null);

  const { data: initialQuotes } = trpc.tq.getQuotes.useQuery(undefined, { refetchInterval: 3000 });
  const { data: signals } = trpc.signal.list.useQuery({ limit: 5 });
  const { data: indicators } = trpc.indicator.list.useQuery();
  const { data: serviceStatus } = trpc.tq.getServiceStatus.useQuery(undefined, { refetchInterval: 5000 });

  useEffect(() => {
    if (initialQuotes) setQuotes(initialQuotes);
  }, [initialQuotes]);

  useEffect(() => {
    const s = io({ path: "/api/socket.io" });
    setSocket(s);
    s.on("connect", () => setConnected(true));
    s.on("disconnect", () => setConnected(false));
    s.on("quotes", (data: QuoteData[]) => setQuotes(data));
    return () => { s.disconnect(); };
  }, []);

  const activeIndicators = indicators?.filter(i => i.isActive).length || 0;
  const todaySignals = signals?.filter(s => {
    const d = new Date(s.triggeredAt);
    const today = new Date();
    return d.getDate() === today.getDate() && d.getMonth() === today.getMonth();
  }).length || 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">行情总览</h1>
          <p className="text-sm text-muted-foreground mt-1">国债期货主连合约实时监控</p>
        </div>
        <div className="flex items-center gap-3">
          <div className={`flex items-center gap-2 text-sm px-3 py-1.5 rounded-full border ${connected ? "border-green-500/30 bg-green-500/10 text-green-400" : "border-border text-muted-foreground"}`}>
            {connected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
            <span>{connected ? "实时连接" : "轮询模式"}</span>
          </div>
          <Badge variant={serviceStatus?.mode === "live" ? "default" : "secondary"} className="text-xs">
            {serviceStatus?.mode === "live" ? "实盘数据" : "模拟数据"}
          </Badge>
        </div>
      </div>

      {/* Stats Row */}
      <div className="grid grid-cols-3 gap-4">
        <Card className="bg-card border-border">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-primary/10">
                <Activity className="h-4 w-4 text-primary" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground">活跃指标</p>
                <p className="text-xl font-bold">{activeIndicators}</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="bg-card border-border">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-yellow-500/10">
                <Bell className="h-4 w-4 text-yellow-400" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground">今日信号</p>
                <p className="text-xl font-bold">{todaySignals}</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="bg-card border-border">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-blue-500/10">
                <BarChart2 className="h-4 w-4 text-blue-400" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground">监控合约</p>
                <p className="text-xl font-bold">4</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Quote Cards */}
      <div>
        <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-3">实时行情</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {Object.entries(CONTRACT_LABELS).map(([contract, info]) => {
            const q = quotes.find(q => q.contract === contract);
            const isUp = (q?.change || 0) >= 0;
            return (
              <Card
                key={contract}
                className="bg-card border-border hover:border-primary/40 transition-all cursor-pointer group"
                onClick={() => setLocation(`/kline?contract=${encodeURIComponent(contract)}`)}
              >
                <CardHeader className="pb-2 pt-4 px-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <CardTitle className="text-base font-bold">{info.name}</CardTitle>
                      <p className="text-xs text-muted-foreground">{info.desc}</p>
                    </div>
                    <Badge variant="outline" className={`text-xs ${isUp ? "border-green-500/40 text-green-400" : "border-red-500/40 text-red-400"}`}>
                      {isUp ? <TrendingUp className="h-3 w-3 mr-1" /> : <TrendingDown className="h-3 w-3 mr-1" />}
                      {isUp ? "涨" : "跌"}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="px-4 pb-4">
                  <div className="space-y-2">
                    <div className="flex items-baseline gap-2">
                      <span className={`text-2xl font-bold font-mono ${isUp ? "text-green-400" : "text-red-400"}`}>
                        {q?.lastPrice?.toFixed(3) || "--"}
                      </span>
                      <span className={`text-sm font-mono ${isUp ? "text-green-400" : "text-red-400"}`}>
                        {q?.change !== undefined ? (isUp ? "+" : "") + q.change.toFixed(3) : "--"}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">涨跌幅</span>
                        <span className={`font-mono ${isUp ? "text-green-400" : "text-red-400"}`}>
                          {q?.changePercent !== undefined ? (isUp ? "+" : "") + q.changePercent.toFixed(2) + "%" : "--"}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">成交量</span>
                        <span className="font-mono text-foreground">{q?.volume?.toLocaleString() || "--"}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">买一</span>
                        <span className="font-mono text-foreground">{q?.bidPrice?.toFixed(3) || "--"}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">卖一</span>
                        <span className="font-mono text-foreground">{q?.askPrice?.toFixed(3) || "--"}</span>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>

      {/* Recent Signals */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="bg-card border-border">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-semibold">最近信号</CardTitle>
              <Button variant="ghost" size="sm" className="text-xs h-7" onClick={() => setLocation("/signals")}>
                查看全部
              </Button>
            </div>
          </CardHeader>
          <CardContent className="px-4 pb-4">
            {signals && signals.length > 0 ? (
              <div className="space-y-2">
                {signals.slice(0, 5).map(signal => (
                  <div key={signal.id} className="flex items-center justify-between py-2 border-b border-border/50 last:border-0">
                    <div className="flex items-center gap-2">
                      <div className={`w-2 h-2 rounded-full ${signal.signalType === "buy" ? "bg-green-400" : signal.signalType === "sell" ? "bg-red-400" : "bg-yellow-400"}`} />
                      <div>
                        <p className="text-xs font-medium">{signal.indicatorName}</p>
                        <p className="text-xs text-muted-foreground">{CONTRACT_LABELS[signal.contract]?.name || signal.contract}</p>
                      </div>
                    </div>
                    <div className="text-right">
                      <Badge variant="outline" className={`text-xs ${signal.signalType === "buy" ? "border-green-500/40 text-green-400" : signal.signalType === "sell" ? "border-red-500/40 text-red-400" : "border-yellow-500/40 text-yellow-400"}`}>
                        {signal.signalType === "buy" ? "买入" : signal.signalType === "sell" ? "卖出" : "报警"}
                      </Badge>
                      <p className="text-xs text-muted-foreground mt-1">
                        {new Date(signal.triggeredAt).toLocaleTimeString("zh-CN")}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-8 text-muted-foreground">
                <Bell className="h-8 w-8 mx-auto mb-2 opacity-30" />
                <p className="text-sm">暂无信号记录</p>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="bg-card border-border">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-semibold">指标状态</CardTitle>
              <Button variant="ghost" size="sm" className="text-xs h-7" onClick={() => setLocation("/indicators")}>
                管理指标
              </Button>
            </div>
          </CardHeader>
          <CardContent className="px-4 pb-4">
            {indicators && indicators.length > 0 ? (
              <div className="space-y-2">
                {indicators.slice(0, 5).map(ind => (
                  <div key={ind.id} className="flex items-center justify-between py-2 border-b border-border/50 last:border-0">
                    <div className="flex items-center gap-2">
                      <div className={`w-2 h-2 rounded-full ${ind.isActive ? "bg-primary" : "bg-muted-foreground"}`} />
                      <div>
                        <p className="text-xs font-medium">{ind.name}</p>
                        <p className="text-xs text-muted-foreground">{(ind.appliedContracts as string[])?.length || 0} 个合约</p>
                      </div>
                    </div>
                    <Badge
                      variant="outline"
                      className={`text-xs ${ind.convertStatus === "success" ? "border-green-500/40 text-green-400" : ind.convertStatus === "error" ? "border-red-500/40 text-red-400" : "border-yellow-500/40 text-yellow-400"}`}
                    >
                      {ind.convertStatus === "success" ? "已转换" : ind.convertStatus === "error" ? "转换失败" : "待转换"}
                    </Badge>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-8 text-muted-foreground">
                <Activity className="h-8 w-8 mx-auto mb-2 opacity-30" />
                <p className="text-sm">暂无指标，点击"管理指标"添加</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

#!/usr/bin/env python3
"""
改进版天勤量化TQSdk工作进程
支持多周期 K 线、动态订阅、从 stdin 接收命令
通过 stdin/stdout 与 Node.js 后端通信（JSON 协议）
"""
import sys
import os
import json
import time
import threading
import datetime
import select

def send_msg(msg_type, data=None, message=None):
    """向 Node.js 发送 JSON 消息"""
    msg = {"type": msg_type}
    if data is not None:
        msg["data"] = data
    if message is not None:
        msg["message"] = message
    print(json.dumps(msg, ensure_ascii=False), flush=True)

def main():
    tq_username = os.environ.get("TQ_USERNAME", "")
    tq_password = os.environ.get("TQ_PASSWORD", "")
    contracts_str = os.environ.get("TQ_CONTRACTS", "KQ.m@CFFEX.T,KQ.m@CFFEX.TF,KQ.m@CFFEX.TS,KQ.m@CFFEX.TL")
    periods_str = os.environ.get("TQ_PERIODS", "60")
    
    contracts = [c.strip() for c in contracts_str.split(",") if c.strip()]
    periods = [int(p.strip()) for p in periods_str.split(",") if p.strip()]

    if not tq_username or not tq_password:
        send_msg("error", message="No TQ credentials provided")
        sys.exit(1)

    try:
        from tqsdk import TqApi, TqAuth
    except ImportError:
        send_msg("error", message="tqsdk not installed. Run: pip install tqsdk")
        sys.exit(1)

    try:
        api = TqApi(auth=TqAuth(tq_username, tq_password))
    except Exception as e:
        send_msg("error", message=f"TQSdk connection failed: {str(e)}")
        sys.exit(1)

    # 订阅行情和 K 线
    quotes = {}
    klines_dict = {}  # {contract: {period: klines}}
    
    for contract in contracts:
        try:
            quotes[contract] = api.get_quote(contract)
            klines_dict[contract] = {}
            for period in periods:
                # 订阅多周期 K 线
                klines_dict[contract][period] = api.get_kline_serial(contract, period, 200)
        except Exception as e:
            send_msg("error", message=f"Failed to subscribe {contract}: {str(e)}")

    send_msg("ready")

    # 发送初始 K 线数据
    for contract, period_dict in klines_dict.items():
        for period, klines in period_dict.items():
            try:
                bars = []
                for i in range(len(klines)):
                    row = klines.iloc[i]
                    bars.append({
                        "datetime": int(row["datetime"] / 1e6),  # 纳秒 -> 毫秒
                        "open": float(row["open"]) if not (row["open"] != row["open"]) else None,
                        "high": float(row["high"]) if not (row["high"] != row["high"]) else None,
                        "low": float(row["low"]) if not (row["low"] != row["low"]) else None,
                        "close": float(row["close"]) if not (row["close"] != row["close"]) else None,
                        "volume": float(row["volume"]) if not (row["volume"] != row["volume"]) else 0,
                        "openInterest": float(row.get("open_oi", 0)) if "open_oi" in row else 0,
                    })
                send_msg("kline", data={"contract": contract, "period": period, "bars": bars})
            except Exception as e:
                send_msg("error", message=f"Failed to send klines for {contract}: {str(e)}")

    # 主循环：等待行情更新和处理命令
    while True:
        try:
            # 检查 stdin 是否有数据（非阻塞）
            if sys.stdin in select.select([sys.stdin], [], [], 0)[0]:
                try:
                    line = sys.stdin.readline()
                    if line:
                        cmd = json.loads(line.strip())
                        handle_command(cmd, api, contracts, periods, quotes, klines_dict)
                except json.JSONDecodeError:
                    pass
                except Exception as e:
                    send_msg("error", message=f"Command processing error: {str(e)}")
            
            api.wait_update()
            
            # 检查行情变化
            quote_updates = []
            for contract, quote in quotes.items():
                if api.is_changing(quote):
                    try:
                        quote_updates.append({
                            "contract": contract,
                            "lastPrice": float(quote.last_price) if quote.last_price == quote.last_price else 0,
                            "bidPrice": float(quote.bid_price1) if quote.bid_price1 == quote.bid_price1 else 0,
                            "askPrice": float(quote.ask_price1) if quote.ask_price1 == quote.ask_price1 else 0,
                            "volume": int(quote.volume) if quote.volume == quote.volume else 0,
                            "openInterest": int(quote.open_interest) if quote.open_interest == quote.open_interest else 0,
                            "datetime": str(quote.datetime),
                            "change": float(quote.last_price - quote.pre_settlement) if quote.pre_settlement == quote.pre_settlement else 0,
                            "changePercent": float((quote.last_price - quote.pre_settlement) / quote.pre_settlement * 100) if quote.pre_settlement and quote.pre_settlement == quote.pre_settlement else 0,
                        })
                    except Exception:
                        pass
            
            if quote_updates:
                send_msg("quote", data=quote_updates)

            # 检查 K 线更新
            for contract, period_dict in klines_dict.items():
                for period, klines in period_dict.items():
                    if len(klines) > 0 and api.is_changing(klines.iloc[-1], "datetime"):
                        try:
                            last_bar = klines.iloc[-1]
                            send_msg("kline", data={
                                "contract": contract,
                                "period": period,
                                "bars": [{
                                    "datetime": int(last_bar["datetime"] / 1e6),
                                    "open": float(last_bar["open"]),
                                    "high": float(last_bar["high"]),
                                    "low": float(last_bar["low"]),
                                    "close": float(last_bar["close"]),
                                    "volume": float(last_bar["volume"]),
                                    "openInterest": float(last_bar.get("open_oi", 0)),
                                }]
                            })
                        except Exception:
                            pass

        except KeyboardInterrupt:
            break
        except Exception as e:
            send_msg("error", message=str(e))
            time.sleep(1)

    api.close()

def handle_command(cmd, api, contracts, periods, quotes, klines_dict):
    """处理来自 Node.js 的命令"""
    cmd_type = cmd.get("type")
    
    if cmd_type == "subscribe":
        # 订阅新合约
        contract = cmd.get("contract")
        new_periods = cmd.get("periods", [60])
        
        if contract not in contracts:
            try:
                quotes[contract] = api.get_quote(contract)
                klines_dict[contract] = {}
                for period in new_periods:
                    klines_dict[contract][period] = api.get_kline_serial(contract, period, 200)
                contracts.append(contract)
                send_msg("log", message=f"Subscribed to {contract}")
            except Exception as e:
                send_msg("error", message=f"Failed to subscribe {contract}: {str(e)}")
    
    elif cmd_type == "unsubscribe":
        # 取消订阅合约
        contract = cmd.get("contract")
        if contract in contracts:
            contracts.remove(contract)
            if contract in quotes:
                del quotes[contract]
            if contract in klines_dict:
                del klines_dict[contract]
            send_msg("log", message=f"Unsubscribed from {contract}")
    
    elif cmd_type == "update_periods":
        # 更新 K 线周期
        new_periods = cmd.get("periods", [60])
        for contract in contracts:
            if contract in klines_dict:
                # 移除旧周期
                old_periods = list(klines_dict[contract].keys())
                for period in old_periods:
                    if period not in new_periods:
                        del klines_dict[contract][period]
                
                # 添加新周期
                for period in new_periods:
                    if period not in klines_dict[contract]:
                        try:
                            klines_dict[contract][period] = api.get_kline_serial(contract, period, 200)
                        except Exception as e:
                            send_msg("error", message=f"Failed to subscribe {contract} period {period}: {str(e)}")
        send_msg("log", message=f"Updated periods to {new_periods}")

if __name__ == "__main__":
    main()

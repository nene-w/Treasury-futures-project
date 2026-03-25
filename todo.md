# 国债期货量化交易信号监控系统 - TODO

## 数据库 Schema
- [x] users 表（已有）
- [x] tq_configs 表：天勤账户配置（用户名、密码、合约列表）
- [x] indicators 表：通达信指标代码（名称、原始代码、转换后代码）
- [x] signal_records 表：历史信号记录（合约、指标、信号类型、价格、时间）
- [x] email_configs 表：邮件报警配置（SMTP服务器、发件人、收件人）
- [x] kline_cache 表：K线数据缓存（合约、周期、OHLCV数据）

## 后端服务
- [x] TQSdk数据代理服务（Python进程，通过WebSocket/HTTP与Node后端通信）
- [x] 天勤行情订阅API（/api/tq/subscribe、/api/tq/klines）
- [x] 通达信指标解析器（tdxParser.ts：词法分析、AST转换、Python代码生成）
- [x] 指标执行引擎（在Python进程中运行转换后的指标代码）
- [x] 信号检测逻辑（识别买入/卖出信号）
- [x] 邮件报警模块（nodemailer集成，SMTP配置）
- [x] tRPC路由：configs、indicators、signals、klines、email

## 前端界面
- [x] 全局主题配置（深色专业金融风格）
- [x] DashboardLayout集成（侧边栏导航）
- [x] 仪表盘首页（合约行情概览卡片）
- [x] K线图表页（Recharts K线图、成交量图、指标叠加）
- [x] 指标编辑器页（通达信代码输入、转换预览、保存）
- [x] 信号记录页（历史信号表格、筛选、导出）
- [x] 配置管理页（天勤账户、合约选择、邮件配置）
- [x] 实时行情WebSocket连接

## 测试
- [x] 通达信指标解析器单元测试（11个测试全部通过）
- [x] 退出登录测试
- [ ] 信号检测逻辑测试
- [ ] tRPC路由测试

## 集成
- [x] Python TQSdk进程管理（启动/停止/重连）
- [x] 前后端联调验证
- [ ] 检查点保存

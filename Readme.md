发版流程：

bun run version:bump --write
git commit -am "chore: release ..."
bun run publish:packages




Elymono Module 架构方案
一、先确定最终职责
整个系统维持四层分工：
Elymono Core

App、Module、Provider、配置、生命周期、模块排序

InferDI

依赖注入、容器、生命周期作用域、缓存、异步解析、资源释放

Elysia

HTTP、路由、请求生命周期、WebSocket

Elymono CLI / Gen

模块发现、静态入口生成、代码生成，不参与运行时 DI


这与现有源码职责基本一致，不需要推倒重来。


部分	负责什么
InferDI	实际创建、注册、解析 Provider
Elymono 类型注册系统	记录 Provider Key、Value、Deps
Module 系统	汇总模块及其 Provider 类型
Application	校验依赖图，并创建最终 Container


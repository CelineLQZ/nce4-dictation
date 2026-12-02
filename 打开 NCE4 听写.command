#!/bin/bash
# 双击运行：启动本地服务器并在浏览器里打开 NCE4 听写。关掉这个终端窗口就会停止。
cd "$(dirname "$0")"
PORT=3010
if ! lsof -i :$PORT >/dev/null 2>&1; then
  python3 serve.py $PORT &
  sleep 1
fi
open "http://localhost:$PORT"
wait

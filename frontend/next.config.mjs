/** @type {import('next').NextConfig} */
const nextConfig = {
  // 元指令 4.3：纯静态导出，运行时不启动任何常驻 Node.js 服务
  output: 'export',
  // 静态资源由桌面宿主（desktop/main.py）在 127.0.0.1 回环端口挂载 frontend/out
  images: { unoptimized: true },
  trailingSlash: true,
  reactStrictMode: true,
}

export default nextConfig

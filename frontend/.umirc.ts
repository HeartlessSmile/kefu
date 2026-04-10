import { defineConfig } from "@umijs/max";

export default defineConfig({
  npmClient: "npm",
  plugins: ["@umijs/plugins/dist/antd", "@umijs/plugins/dist/request"],
  antd: {},
  // build-time request config: useRequest/request 默认从响应体的 data 字段取值
  request: { dataField: "data" },
  routes: [
    { path: "/login", component: "@/pages/Login" },
    { path: "/register", component: "@/pages/Register" },
    { path: "/", redirect: "/conversations" },
    { path: "/conversations", component: "@/pages/Conversations" },
    { path: "/faqs", component: "@/pages/Faqs" },
    { path: "/chat/:id", component: "@/pages/Chat" },
  ],
  proxy: {
    "/api": {
      target: "http://localhost:4001",
      changeOrigin: true,
      pathRewrite: { "^/api": "" },
    },
  },
});


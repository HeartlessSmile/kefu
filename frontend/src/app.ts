export const request = {
  timeout: 30000,
  errorConfig: {
    errorThrower: (res: any) => {
      // 约定后端统一返回 { code, message, data }
      if (res && typeof res === "object" && "code" in res) {
        if (res.code !== 0) {
          const err: any = new Error(res.message || "请求失败");
          err.name = "BizError";
          err.info = res;
          throw err;
        }
      }
    },
    errorHandler: (error: any) => {
      // 401：登录态失效或未登录，清理 token 并跳转登录页
      const status = error?.response?.status;
      if (status === 401) {
        localStorage.removeItem("token");
        if (location.pathname !== "/login") {
          location.href = "/login";
        }
      }
      throw error;
    },
  },
  requestInterceptors: [
    (config: any) => {
      const token = localStorage.getItem("token");
      if (token) {
        config.headers = {
          ...(config.headers ?? {}),
          Authorization: `Bearer ${token}`,
        };
      }
      return config;
    },
  ],

  responseInterceptors: [
    (response: any) => {
      console.log(response);
      if(response.data.code === 0) {
        return response.data;
      } else {
        throw new Error(response.data.message);
      }
    },
  ],
};


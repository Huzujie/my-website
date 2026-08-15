const { buildAgentReply } = require("./agents");

const API_CONFIG = {
  // Keep this empty in the teaching package. Students can use their own backend URL.
  baseUrl: "",
  chatPath: "/api/chat",
  timeout: 120000
};

const AUTH_TOKEN_KEY = "authToken";
const LEGACY_TOKEN_KEY = "token";
const AUTH_USER_KEY = "authUser";

function getApiBase() {
  return wx.getStorageSync("apiBaseUrl") || API_CONFIG.baseUrl;
}

function getAuthToken() {
  return wx.getStorageSync(AUTH_TOKEN_KEY) || wx.getStorageSync(LEGACY_TOKEN_KEY) || "";
}

function getStoredUser() {
  const user = wx.getStorageSync(AUTH_USER_KEY);
  return user && typeof user === "object" ? user : null;
}

function saveAuthSession(data) {
  const token = data && data.token;
  const user = data && data.user;
  if (token) {
    wx.setStorageSync(AUTH_TOKEN_KEY, token);
    wx.removeStorageSync(LEGACY_TOKEN_KEY);
  }
  if (user && typeof user === "object") {
    wx.setStorageSync(AUTH_USER_KEY, user);
  }
  return user || null;
}

function clearAuthSession() {
  wx.removeStorageSync(AUTH_TOKEN_KEY);
  wx.removeStorageSync(LEGACY_TOKEN_KEY);
  wx.removeStorageSync(AUTH_USER_KEY);
}

function localAgentReply(agent, message, moduleTitle) {
  return new Promise((resolve) => {
    setTimeout(() => {
      resolve({
        content: buildAgentReply(agent, message, moduleTitle),
        source: "local"
      });
    }, 450);
  });
}

function request({ url, method = "GET", data = {}, header = {} }) {
  const baseUrl = getApiBase();
  if (!baseUrl) {
    return Promise.reject(new Error("API_BASE_EMPTY"));
  }

  const token = getAuthToken();
  const headers = {
    "Content-Type": "application/json;charset=UTF-8",
    ...header
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  return new Promise((resolve, reject) => {
    wx.request({
      url: `${baseUrl}${url}`,
      method,
      data,
      header: headers,
      timeout: API_CONFIG.timeout,
      success(res) {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(res.data && Object.prototype.hasOwnProperty.call(res.data, "data") ? res.data.data : res.data);
          return;
        }
        if (res.statusCode === 401) {
          clearAuthSession();
          reject(new Error("UNAUTHORIZED"));
          return;
        }
        reject(new Error((res.data && res.data.message) || "REQUEST_FAILED"));
      },
      fail(err) {
        reject(err);
      }
    });
  });
}

function uploadAttachment(attachment) {
  const baseUrl = getApiBase();
  if (!baseUrl) {
    return Promise.reject(new Error("API_BASE_EMPTY"));
  }
  if (!wx.uploadFile) {
    return Promise.reject(new Error("UPLOAD_NOT_SUPPORTED"));
  }

  const token = getAuthToken();
  const header = {};
  if (token) {
    header.Authorization = `Bearer ${token}`;
  }

  return new Promise((resolve, reject) => {
    wx.uploadFile({
      url: `${baseUrl}/api/upload`,
      filePath: attachment.path,
      name: "file",
      formData: {
        type: attachment.type,
        name: attachment.name
      },
      header,
      timeout: API_CONFIG.timeout,
      success(res) {
        let body = {};
        try {
          body = typeof res.data === "string" ? JSON.parse(res.data) : res.data;
        } catch (err) {
          reject(new Error("UPLOAD_INVALID_RESPONSE"));
          return;
        }
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(body && Object.prototype.hasOwnProperty.call(body, "data") ? body.data : body);
          return;
        }
        reject(new Error((body && body.message) || "UPLOAD_FAILED"));
      },
      fail(err) {
        reject(err);
      }
    });
  });
}

function getWechatLoginCode() {
  return new Promise((resolve, reject) => {
    if (!wx.login) {
      reject(new Error("WX_LOGIN_NOT_SUPPORTED"));
      return;
    }
    wx.login({
      success(res) {
        if (res.code) {
          resolve(res.code);
          return;
        }
        reject(new Error("WX_LOGIN_CODE_EMPTY"));
      },
      fail(err) {
        reject(err);
      }
    });
  });
}

function loginWithWechat(profile = {}) {
  return getWechatLoginCode()
    .then((code) => request({
      url: "/api/login/wechat",
      method: "POST",
      data: {
        code,
        profile
      }
    }))
    .then((data) => {
      saveAuthSession(data);
      return data;
    });
}

function loginWithPhoneNumber(phoneCode, profile = {}) {
  return getWechatLoginCode()
    .then((code) => request({
      url: "/api/login/phone",
      method: "POST",
      data: {
        code,
        phoneCode,
        profile
      }
    }))
    .then((data) => {
      saveAuthSession(data);
      return data;
    });
}

function loginWithDevPhoneNumber(profile = {}) {
  return getWechatLoginCode()
    .then((code) => request({
      url: "/api/login/phone",
      method: "POST",
      data: {
        code,
        phoneCode: "dev-phone-code",
        profile
      }
    }))
    .then((data) => {
      saveAuthSession(data);
      return data;
    });
}

function fetchCurrentUser() {
  return request({
    url: "/api/me"
  }).then((data) => {
    if (data && data.user) {
      saveAuthSession({
        user: data.user
      });
      return data.user;
    }
    return null;
  });
}

function fetchAuthConfig() {
  return request({
    url: "/api/auth/config"
  }).then((data) => data || {
    mode: "dev",
    canUseWechatPhoneNumber: false,
    devPhoneLabel: "开发测试号"
  });
}

function fetchPlans() {
  return request({
    url: "/api/plans"
  }).then((data) => data || {
    plans: [],
    currentPlan: null
  });
}

function fetchSupport() {
  return request({
    url: "/api/support"
  }).then((data) => data.support || null);
}

function redeemCreditCode(code) {
  return request({
    url: "/api/redeem",
    method: "POST",
    data: {
      code
    }
  }).then((data) => {
    if (data && data.user) {
      saveAuthSession({
        user: data.user
      });
    }
    return data;
  });
}

function logout() {
  return request({
    url: "/api/logout",
    method: "POST"
  }).catch(() => null).then(() => {
    clearAuthSession();
  });
}

function fetchAgents() {
  return request({
    url: "/api/agents"
  }).then((data) => data.agents || []);
}

function fetchRemoteRecent() {
  return request({
    url: "/api/recent"
  }).then((data) => data.recent || []);
}

function syncRemoteRecent(recent) {
  return request({
    url: "/api/recent",
    method: "PUT",
    data: {
      recent
    }
  }).then((data) => data.recent || []);
}

function fetchRemoteFavoriteIds() {
  return request({
    url: "/api/favorites"
  }).then((data) => data.favoriteAgentIds || []);
}

function syncRemoteFavoriteIds(favoriteAgentIds) {
  return request({
    url: "/api/favorites",
    method: "PUT",
    data: {
      favoriteAgentIds
    }
  }).then((data) => data.favoriteAgentIds || []);
}

function fetchAgentDetail(id) {
  return request({
    url: `/api/agents/${encodeURIComponent(id)}`
  }).then((data) => data.agent || null);
}

function fetchAdminAgents() {
  return request({
    url: "/api/admin/agents"
  }).then((data) => data.agents || []);
}

function fetchAdminUsers() {
  return request({
    url: "/api/admin/users"
  }).then((data) => data || {
    users: [],
    plans: []
  });
}

function updateAdminUserPlan(userId, planId) {
  return request({
    url: `/api/admin/users/${encodeURIComponent(userId)}`,
    method: "PATCH",
    data: {
      planId
    }
  }).then((data) => data);
}

function fetchAdminRedeemConfig() {
  return request({
    url: "/api/admin/redeem-codes/config"
  }).then((data) => data || {
    creditOptions: []
  });
}

function createAdminRedeemCode(credits, note = "") {
  return request({
    url: "/api/admin/redeem-codes",
    method: "POST",
    data: {
      credits,
      note
    }
  }).then((data) => data);
}

function fetchAdminRedeemCodes(code = "") {
  const query = code ? `?code=${encodeURIComponent(code)}` : "";
  return request({
    url: `/api/admin/redeem-codes${query}`
  }).then((data) => data || {
    records: []
  });
}

function destroyAdminRedeemCode(recordId) {
  return request({
    url: `/api/admin/redeem-codes/${encodeURIComponent(recordId)}`,
    method: "DELETE"
  }).then((data) => data || {
    records: []
  });
}

function fetchAdminSupport() {
  return request({
    url: "/api/admin/support"
  }).then((data) => data.support || null);
}

function updateAdminSupport(support) {
  return request({
    url: "/api/admin/support",
    method: "PATCH",
    data: {
      support
    }
  }).then((data) => data.support || null);
}

function createAdminAgent(agent) {
  return request({
    url: "/api/admin/agents",
    method: "POST",
    data: agent
  }).then((data) => data);
}

function updateAdminAgent(agentId, patch) {
  return request({
    url: `/api/admin/agents/${encodeURIComponent(agentId)}`,
    method: "PATCH",
    data: patch
  }).then((data) => data);
}

function hideAdminAgent(agentId) {
  return request({
    url: `/api/admin/agents/${encodeURIComponent(agentId)}`,
    method: "DELETE"
  }).then((data) => data);
}

function importAdminAgents(agents) {
  return request({
    url: "/api/admin/agents/import",
    method: "POST",
    data: {
      agents
    }
  }).then((data) => data.agents || []);
}

function resetAdminAgents() {
  return request({
    url: "/api/admin/agents/reset",
    method: "POST"
  }).then((data) => data.agents || []);
}

function deleteAttachment(serverId) {
  if (!serverId) {
    return Promise.resolve({
      deleted: false
    });
  }
  return request({
    url: `/api/upload/${encodeURIComponent(serverId)}`,
    method: "DELETE"
  });
}

function sendAgentMessage({ agent, message, moduleTitle, history = [], attachments = [] }) {
  if (!getApiBase()) {
    return localAgentReply(agent, message, moduleTitle);
  }

  return request({
    url: API_CONFIG.chatPath,
    method: "POST",
    data: {
      agentId: agent.id,
      agentName: agent.name,
      parentId: agent.parentId,
      parentName: agent.parentName,
      moduleTitle,
      message,
      messages: history,
      attachments,
      prompt: {
        intro: agent.intro,
        guide: agent.guide,
        framework: agent.framework,
        sample: agent.sample
      }
    }
  }).then((data) => {
    if (data && data.user) {
      saveAuthSession({
        user: data.user
      });
    }
    if (typeof data === "string") {
      return {
        content: data,
        source: "remote"
      };
    }
    return {
      content: data.content || data.reply || data.message || "",
      source: data.source || "remote",
      raw: data
    };
  }).catch((err) => {
    if (err.message === "API_BASE_EMPTY") {
      return localAgentReply(agent, message, moduleTitle);
    }
    throw err;
  });
}

function saveApiBaseUrl(baseUrl) {
  const cleanUrl = baseUrl.trim().replace(/\/$/, "");
  wx.setStorageSync("apiBaseUrl", cleanUrl);
  return cleanUrl;
}

function clearApiBaseUrl() {
  wx.removeStorageSync("apiBaseUrl");
}

function getRuntimeConfig() {
  return {
    baseUrl: getApiBase(),
    chatPath: API_CONFIG.chatPath,
    hasToken: Boolean(getAuthToken())
  };
}

function getLegacySendAgentMessage({ agent, message, moduleTitle }) {
  if (!getApiBase()) {
    return new Promise((resolve) => {
      setTimeout(() => {
        resolve({
          content: buildAgentReply(agent, message, moduleTitle)
        });
      }, 450);
    });
  }

  return sendAgentMessage({ agent, message, moduleTitle });
}

module.exports = {
  request,
  uploadAttachment,
  loginWithWechat,
  loginWithPhoneNumber,
  loginWithDevPhoneNumber,
  fetchCurrentUser,
  fetchAuthConfig,
  fetchPlans,
  fetchSupport,
  redeemCreditCode,
  logout,
  fetchAgents,
  fetchAgentDetail,
  fetchRemoteRecent,
  syncRemoteRecent,
  fetchRemoteFavoriteIds,
  syncRemoteFavoriteIds,
  fetchAdminUsers,
  updateAdminUserPlan,
  fetchAdminRedeemConfig,
  createAdminRedeemCode,
  fetchAdminRedeemCodes,
  destroyAdminRedeemCode,
  fetchAdminSupport,
  updateAdminSupport,
  fetchAdminAgents,
  createAdminAgent,
  updateAdminAgent,
  hideAdminAgent,
  importAdminAgents,
  resetAdminAgents,
  deleteAttachment,
  getStoredUser,
  saveAuthSession,
  clearAuthSession,
  sendAgentMessage,
  saveApiBaseUrl,
  clearApiBaseUrl,
  getRuntimeConfig,
  getLegacySendAgentMessage
};

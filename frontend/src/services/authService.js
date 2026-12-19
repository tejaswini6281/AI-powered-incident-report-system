
import { apiRequest } from "./api";

export async function registerUser(userData) {
  return apiRequest("/auth/register", {
    method: "POST",
    body: JSON.stringify(userData),
  });
}

export async function loginUser(credentials) {
  const data = await apiRequest("/auth/login", {
    method: "POST",
    body: JSON.stringify(credentials),
  });

  localStorage.setItem("civexa_token", data.access_token);
  localStorage.setItem("civexa_user", JSON.stringify(data.user));

  return data;
}

export function logoutUser() {
  localStorage.removeItem("civexa_token");
  localStorage.removeItem("civexa_user");
}

export function getCurrentUser() {
  const user = localStorage.getItem("civexa_user");
  return user ? JSON.parse(user) : null;
}

import axios from "axios";

export const setAuthHeaders = (userData) => {
  if (!userData || !userData.client_id || !userData.role) {
    console.error("❌ Invalid userData:", userData);
    return;
  }

  axios.defaults.headers.common["x-client-id"] = userData.client_id;
  axios.defaults.headers.common["x-role"] = userData.role.toLowerCase();

  console.log("✅ Headers set globally:", {
    client_id: userData.client_id,
    role: userData.role
  });
};
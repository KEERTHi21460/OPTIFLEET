exports.onboardingTemplate = ({ username, email, password, client_id, loginUrl, mobileUrl }) => ({
  subject: "Welcome to OptiFleet - A Solution by NeoGeoInfo Technologies!",
  html: `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="UTF-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
    </head>
    <body style="margin:0; padding:0; background:#f0f4f8; font-family: Arial, sans-serif;">

      <table width="100%" cellpadding="0" cellspacing="0" style="background:#f0f4f8; padding: 40px 0;">
        <tr>
          <td align="center">
            <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff; border-radius:16px; overflow:hidden; box-shadow: 0 4px 24px rgba(0,0,0,0.08);">
              
              <!-- HEADER -->
              <tr>
                <td style="background: linear-gradient(135deg, #0052cc, #00a3ff); padding: 40px 40px 30px; text-align:center;">
                  <h1 style="margin:0; color:#ffffff; font-size:30px; font-weight:800; letter-spacing:-0.5px;">OptiFleet</h1>
                  <p style="margin:8px 0 0; color:rgba(255,255,255,0.75); font-size:13px; letter-spacing:1.5px; text-transform:uppercase;">A Solution by NeoGeoInfo Technologies</p>
                  <div style="margin-top:20px; width:50px; height:4px; background:rgba(255,255,255,0.4); border-radius:2px; margin-left:auto; margin-right:auto;"></div>
                </td>
              </tr>

              <!-- WELCOME MESSAGE -->
              <tr>
                <td style="padding: 36px 40px 20px;">
                  <h2 style="margin:0 0 10px; font-size:22px; color:#0d1f3c; font-weight:700;">Welcome aboard, ${username}! 👋</h2>
                  <p style="margin:0; font-size:15px; color:#4a5568; line-height:1.8;">
                    We're excited to have you with us. Your account is fully set up and ready to use.
                    Below are your login credentials to get started on the platform.
                  </p>
                </td>
              </tr>

              <!-- CREDENTIALS BOX -->
              <tr>
                <td style="padding: 10px 40px 20px;">
                  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f0f7ff; border:1px solid #c3dafe; border-radius:12px; overflow:hidden;">
                    <tr>
                      <td style="padding: 16px 24px; background:#dbeafe; border-bottom:1px solid #c3dafe;">
                        <p style="margin:0; font-size:13px; font-weight:700; color:#1e40af; text-transform:uppercase; letter-spacing:1px;">🔑 Your Login Credentials</p>
                      </td>
                    </tr>
                    <tr>
                      <td style="padding: 20px 24px;">
                        <table width="100%" cellpadding="0" cellspacing="0">
                          <tr>
                            <td colspan="2" style="border-top:1px solid #e2e8f0;"></td>
                          </tr>
                          <tr>
                            <td style="padding: 8px 0; font-size:13px; color:#64748b; font-weight:600;">Username / Email</td>
                            <td style="padding: 8px 0; font-size:13px; color:#0d1f3c; font-weight:600;">${email}</td>
                          </tr>
                          <tr>
                            <td colspan="2" style="border-top:1px solid #e2e8f0;"></td>
                          </tr>
                          <tr>
                            <td style="padding: 8px 0; font-size:13px; color:#64748b; font-weight:600;">Password</td>
                            <td style="padding: 8px 0;">
                              <span style="font-family:monospace; font-size:14px; background:#fff; border:1px solid #c3dafe; padding:3px 10px; border-radius:6px; color:#0d1f3c; font-weight:700;">${password}</span>
                            </td>
                          </tr>
                          ${client_id ? `
                          <tr>
                            <td colspan="2" style="border-top:1px solid #e2e8f0;"></td>
                          </tr>
                          <tr>
                            <td style="padding: 8px 0; font-size:13px; color:#64748b; font-weight:600;">Client ID</td>
                            <td style="padding: 8px 0; font-size:13px; color:#0d1f3c; font-weight:600;">${client_id}</td>
                          </tr>` : ""}
                        </table>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>

              <!-- CTA BUTTON -->
              <tr>
                <td style="padding: 10px 40px 20px; text-align:center;">
                  <a href="${loginUrl}" style="display:inline-block; padding:14px 40px; background:linear-gradient(135deg,#0052cc,#00a3ff); color:#ffffff; font-size:15px; font-weight:700; text-decoration:none; border-radius:50px; letter-spacing:0.3px;">
                    Log In to OptiFleet →
                  </a>
                </td>
              </tr>


              <!-- SECURITY NOTE -->
              <tr>
                <td style="padding: 0 40px 30px;">
                  <table width="100%" cellpadding="0" cellspacing="0" style="background:#fffbeb; border:1px solid #fcd34d; border-radius:12px;">
                    <tr>
                      <td style="padding:14px 20px; font-size:13px; color:#78350f; line-height:1.7;">
                        ⚠️ <strong>Security tip:</strong> Please change your password after your first login. Do not share your credentials with anyone.
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>

              <!-- FOOTER -->
              <tr>
                <td style="background:#f8fafc; border-top:1px solid #e2e8f0; padding:24px 40px; text-align:center;">
                  <p style="margin:0 0 4px; font-size:13px; font-weight:700; color:#0d1f3c;">NeoGeoInfo Technologies</p>
                  <p style="margin:0; font-size:12px; color:#94a3b8;">This is an automated message. Please do not reply directly to this email.</p>
                </td>
              </tr>

            </table>
          </td>
        </tr>
      </table>

    </body>
    </html>
  `,
});

exports.passwordUpdatedTemplate = ({ username, email, password, client_id, loginUrl }) => ({
  subject: "Your OptiFleet Password Has Been Updated",
  html: `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="UTF-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
    </head>
    <body style="margin:0; padding:0; background:#f0f4f8; font-family: Arial, sans-serif;">
      <table width="100%" cellpadding="0" cellspacing="0" style="background:#f0f4f8; padding: 40px 0;">
        <tr>
          <td align="center">
            <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff; border-radius:16px; overflow:hidden; box-shadow: 0 4px 24px rgba(0,0,0,0.08);">
              <tr>
                <td style="background: linear-gradient(135deg, #0052cc, #00a3ff); padding: 36px 40px 28px; text-align:center;">
                  <h1 style="margin:0; color:#ffffff; font-size:30px; font-weight:800;">OptiFleet</h1>
                  <p style="margin:8px 0 0; color:rgba(255,255,255,0.75); font-size:13px; letter-spacing:1.5px; text-transform:uppercase;">A Solution by NeoGeoInfo Technologies</p>
                </td>
              </tr>
              <tr>
                <td style="padding: 36px 40px 20px;">
                  <h2 style="margin:0 0 10px; font-size:22px; color:#0d1f3c; font-weight:700;">Password updated</h2>
                  <p style="margin:0; font-size:15px; color:#4a5568; line-height:1.8;">
                    Hi ${username}, your OptiFleet password has been updated by an administrator.
                    Use the credentials below for your next login.
                  </p>
                </td>
              </tr>
              <tr>
                <td style="padding: 10px 40px 20px;">
                  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f0f7ff; border:1px solid #c3dafe; border-radius:12px; overflow:hidden;">
                    <tr>
                      <td style="padding: 16px 24px; background:#dbeafe; border-bottom:1px solid #c3dafe;">
                        <p style="margin:0; font-size:13px; font-weight:700; color:#1e40af; text-transform:uppercase; letter-spacing:1px;">Updated Login Credentials</p>
                      </td>
                    </tr>
                    <tr>
                      <td style="padding: 20px 24px;">
                        <table width="100%" cellpadding="0" cellspacing="0">
                          <tr>
                            <td style="padding: 8px 0; font-size:13px; color:#64748b; font-weight:600;">Username / Email</td>
                            <td style="padding: 8px 0; font-size:13px; color:#0d1f3c; font-weight:600;">${email}</td>
                          </tr>
                          <tr>
                            <td colspan="2" style="border-top:1px solid #e2e8f0;"></td>
                          </tr>
                          <tr>
                            <td style="padding: 8px 0; font-size:13px; color:#64748b; font-weight:600;">New Password</td>
                            <td style="padding: 8px 0;">
                              <span style="font-family:monospace; font-size:14px; background:#fff; border:1px solid #c3dafe; padding:3px 10px; border-radius:6px; color:#0d1f3c; font-weight:700;">${password}</span>
                            </td>
                          </tr>
                          ${client_id ? `
                          <tr>
                            <td colspan="2" style="border-top:1px solid #e2e8f0;"></td>
                          </tr>
                          <tr>
                            <td style="padding: 8px 0; font-size:13px; color:#64748b; font-weight:600;">Client ID</td>
                            <td style="padding: 8px 0; font-size:13px; color:#0d1f3c; font-weight:600;">${client_id}</td>
                          </tr>` : ""}
                        </table>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
              <tr>
                <td style="padding: 10px 40px 20px; text-align:center;">
                  <a href="${loginUrl}" style="display:inline-block; padding:14px 40px; background:linear-gradient(135deg,#0052cc,#00a3ff); color:#ffffff; font-size:15px; font-weight:700; text-decoration:none; border-radius:50px;">
                    Log In to OptiFleet
                  </a>
                </td>
              </tr>
              <tr>
                <td style="padding: 0 40px 30px;">
                  <table width="100%" cellpadding="0" cellspacing="0" style="background:#fffbeb; border:1px solid #fcd34d; border-radius:12px;">
                    <tr>
                      <td style="padding:14px 20px; font-size:13px; color:#78350f; line-height:1.7;">
                        <strong>Security tip:</strong> If you did not request this change, contact your administrator immediately.
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
              <tr>
                <td style="background:#f8fafc; border-top:1px solid #e2e8f0; padding:24px 40px; text-align:center;">
                  <p style="margin:0 0 4px; font-size:13px; font-weight:700; color:#0d1f3c;">NeoGeoInfo Technologies</p>
                  <p style="margin:0; font-size:12px; color:#94a3b8;">This is an automated message. Please do not reply directly to this email.</p>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </body>
    </html>
  `,
});

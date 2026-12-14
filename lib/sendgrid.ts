import type { EmailOTPOptions } from "better-auth/plugins";

type EmailOTPData = Parameters<EmailOTPOptions["sendVerificationOTP"]>[0];

const subjectByType: Record<EmailOTPData["type"], string> = {
  "sign-in": "Your DevCrew sign-in code",
  "email-verification": "Verify your DevCrew email",
  "forget-password": "Reset your DevCrew password",
  "change-email": "Confirm your DevCrew email change",
};

export async function sendEmailOTP({
  email,
  otp,
  type,
}: EmailOTPData): Promise<void> {
  const apiKey = process.env.SENDGRID_API_KEY;
  const fromEmail = process.env.SENDGRID_FROM_EMAIL;

  if (!apiKey || !fromEmail) {
    throw new Error(
      "SendGrid is not configured. Set SENDGRID_API_KEY and SENDGRID_FROM_EMAIL.",
    );
  }

  const response = await fetch("https://api.sendgrid.com/v3/mail/send", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      personalizations: [{ to: [{ email }] }],
      from: { email: fromEmail, name: "DevCrew" },
      subject: subjectByType[type],
      content: [
        {
          type: "text/plain",
          value: `Your DevCrew verification code is ${otp}. It expires in five minutes. If you did not request this code, you can ignore this email.`,
        },
      ],
    }),
  });

  if (!response.ok) {
    throw new Error(`SendGrid email delivery failed with HTTP ${response.status}.`);
  }
}

import { afterEach, describe, expect, it, vi } from "vitest";
import { sendEmailOTP } from "./sendgrid";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("sendEmailOTP", () => {
  it("sends a reset OTP using the configured SendGrid sender", async () => {
    vi.stubEnv("SENDGRID_API_KEY", "test-api-key");
    vi.stubEnv("SENDGRID_FROM_EMAIL", "no-reply@example.com");
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(null, { status: 202 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await sendEmailOTP({
      email: "person@example.com",
      otp: "123456",
      type: "forget-password",
    });

    const [url, request] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://api.sendgrid.com/v3/mail/send");
    expect(request?.headers).toMatchObject({
      Authorization: "Bearer test-api-key",
      "Content-Type": "application/json",
    });
    expect(JSON.parse(String(request?.body))).toMatchObject({
      personalizations: [{ to: [{ email: "person@example.com" }] }],
      from: { email: "no-reply@example.com", name: "DevCrew" },
      subject: "Reset your DevCrew password",
      content: [{ type: "text/plain", value: expect.stringContaining("123456") }],
    });
  });

  it("reports missing SendGrid configuration", async () => {
    vi.stubEnv("SENDGRID_API_KEY", "");
    vi.stubEnv("SENDGRID_FROM_EMAIL", "");

    await expect(
      sendEmailOTP({
        email: "person@example.com",
        otp: "123456",
        type: "forget-password",
      }),
    ).rejects.toThrow("Set SENDGRID_API_KEY and SENDGRID_FROM_EMAIL.");
  });

  it("reports rejected SendGrid requests", async () => {
    vi.stubEnv("SENDGRID_API_KEY", "test-api-key");
    vi.stubEnv("SENDGRID_FROM_EMAIL", "no-reply@example.com");
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 401 })),
    );

    await expect(
      sendEmailOTP({
        email: "person@example.com",
        otp: "123456",
        type: "forget-password",
      }),
    ).rejects.toThrow("SendGrid email delivery failed with HTTP 401.");
  });
});

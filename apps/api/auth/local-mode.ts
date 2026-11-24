export type LocalAuthenticationMode =
  "deployed" | "local-full-security" | "local-fast-path" | "invalid";

type LocalAuthenticationInput = {
  appEnv?: string;
  configuredOrigin: string;
  requestOrigin: string;
  fastPathSetting?: string;
  isolatedDatabaseSetting?: string;
};

const developmentOrigin = "http://127.0.0.1:5173";

export function localAuthenticationMode({
  appEnv,
  configuredOrigin,
  requestOrigin,
  fastPathSetting,
  isolatedDatabaseSetting,
}: LocalAuthenticationInput): LocalAuthenticationMode {
  const setting = fastPathSetting?.trim().toLowerCase();
  const isolatedDatabase = isolatedDatabaseSetting?.trim().toLowerCase();
  if (setting && setting !== "true" && setting !== "false") return "invalid";
  if (isolatedDatabase && isolatedDatabase !== "true") return "invalid";

  const localRuntime =
    appEnv === "development" &&
    isolatedDatabase === "true" &&
    configuredOrigin === developmentOrigin &&
    requestOrigin === developmentOrigin;

  if (setting === "true") return localRuntime ? "local-fast-path" : "invalid";
  if (localRuntime) return "local-full-security";
  return "deployed";
}

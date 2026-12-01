const DUPLICATE_ACCOUNT_CODE = "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL";

export async function isDuplicateAccountResponse(response: Response) {
  if (response.status !== 422) return false;
  const body = (await response
    .clone()
    .json()
    .catch(() => null)) as { code?: unknown } | null;
  return body?.code === DUPLICATE_ACCOUNT_CODE;
}

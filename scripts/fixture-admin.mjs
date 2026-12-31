// Opt-in only. The calling scripts upload and remove files in the local TEST service.
export async function fixtureAdmin(origin) {
  const cookie = process.env.TEST_ADMIN_COOKIE;
  if (origin !== "http://localhost:3003" || !cookie) {
    throw new Error("Use the isolated TEST API and supply its TEST_ADMIN_COOKIE session.");
  }
  const response = await fetch(origin + "/api/auth/csrf", { headers: { Cookie: cookie } });
  if (!response.ok) throw new Error("A current TEST admin session is required.");
  const { csrfToken } = await response.json();
  return (url, options = {}) => {
    const target = new URL(url, origin);
    if (target.origin !== origin) throw new Error("Unexpected fixture origin");
    return fetch(target, {
      ...options,
      redirect: "error",
      headers: { ...options.headers, Cookie: cookie, Origin: origin, "X-CSRF-Token": csrfToken },
    });
  };
}

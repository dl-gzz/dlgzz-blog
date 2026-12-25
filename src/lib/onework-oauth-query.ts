// NextURL rewrites loopback literals even inside encoded query values.
// A standard Fetch Request copy preserves the original GET URL without
// trusting proxy headers or accepting a different registered hostname.
export function authorizationParams(request: Request) {
  return new URL(new Request(request).url).searchParams;
}

// Keep the query intact through NextURL on login and localized consent hops.
export function authorizationSearch(params: URLSearchParams) {
  return '?' + params.toString().replaceAll('.', '%2E');
}

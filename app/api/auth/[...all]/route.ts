import { getAuth, originFromRequest } from "@/lib/auth";

export async function GET(request: Request) {
  return getAuth(originFromRequest(request)).handler(request);
}

export async function POST(request: Request) {
  return getAuth(originFromRequest(request)).handler(request);
}

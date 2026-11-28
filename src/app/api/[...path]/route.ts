// Standalone API (same contract as the Spring Boot gateway). Implementation: src/server/router.ts
export const dynamic = "force-dynamic";
export { handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE } from "@/server/router";

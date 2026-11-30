import { ConvexError, v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";

function nonEmpty(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function parseCsvEnv(value: string | undefined, lowercase = false): string[] {
  if (!value) {
    return [];
  }
  return value
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0)
    .map((entry) => (lowercase ? entry.toLowerCase() : entry));
}

function isEnvAdmin(identity: {
  subject: string;
  email?: string;
  emailVerified?: boolean;
}): boolean {
  const adminClerkIds = parseCsvEnv(process.env.ADMIN_CLERK_USER_IDS);
  if (adminClerkIds.includes(identity.subject)) {
    return true;
  }

  const verifiedEmail =
    identity.emailVerified === true ? nonEmpty(identity.email)?.toLowerCase() : undefined;
  if (!verifiedEmail) {
    return false;
  }

  const adminEmails = parseCsvEnv(process.env.ADMIN_EMAILS, true);
  return adminEmails.includes(verifiedEmail);
}

function deriveDisplayName(identity: {
  name?: string;
  givenName?: string;
  email?: string;
}): string {
  const name = nonEmpty(identity.name);
  if (name) {
    return name.slice(0, 80);
  }
  const givenName = nonEmpty(identity.givenName);
  if (givenName) {
    return givenName.slice(0, 80);
  }
  const email = nonEmpty(identity.email);
  if (email) {
    const localPart = email.split("@")[0]?.trim();
    if (localPart) {
      return localPart.slice(0, 80);
    }
  }
  return "Neighbor";
}

export const syncCurrentUser = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      throw new ConvexError({
        code: "UNAUTHENTICATED",
        message: "Authentication required.",
      });
    }

    const now = Date.now();
    const displayName = deriveDisplayName(identity);
    const email = nonEmpty(identity.email);
    const envAdmin = isEnvAdmin(identity);

    const existing = await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerkId", identity.subject))
      .unique();

    if (existing) {
      const role = envAdmin ? "admin" : existing.role;
      await ctx.db.patch(existing._id, {
        displayName,
        email: email ?? existing.email,
        role,
        updatedAt: now,
      });
      return existing._id;
    }

    return await ctx.db.insert("users", {
      clerkId: identity.subject,
      displayName,
      email,
      role: envAdmin ? "admin" : "user",
      isTrustedLender: false,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const me = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      return null;
    }

    const user = await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerkId", identity.subject))
      .unique();

    if (!user) {
      return null;
    }

    return {
      _id: user._id,
      displayName: user.displayName,
      role: user.role,
      isTrustedLender: user.isTrustedLender,
      createdAt: user.createdAt,
    };
  },
});

export const promoteAdminByClerkId = internalMutation({
  args: { clerkId: v.string() },
  handler: async (ctx, args) => {
    const user = await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerkId", args.clerkId))
      .unique();

    if (!user) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "User not found for clerkId.",
      });
    }

    await ctx.db.patch(user._id, {
      role: "admin",
      updatedAt: Date.now(),
    });
    return user._id;
  },
});

export const demoteAdminByClerkId = internalMutation({
  args: { clerkId: v.string() },
  handler: async (ctx, args) => {
    const user = await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerkId", args.clerkId))
      .unique();

    if (!user) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "User not found for clerkId.",
      });
    }

    await ctx.db.patch(user._id, {
      role: "user",
      updatedAt: Date.now(),
    });
    return user._id;
  },
});

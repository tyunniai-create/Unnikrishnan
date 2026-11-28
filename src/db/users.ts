import { eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { users } from './schema.ts';

export type UserRole =
  | 'SUPER_ADMIN'
  | 'PRICING_MANAGER'
  | 'SALES_ENGINEER'
  | 'VIEWER_APPROVER';

export async function getOrCreateFirebaseUser(
  uid: string,
  email: string,
  fullName?: string
) {
  try {
    const normalizedEmail = email.trim().toLowerCase();
    const existingByEmail = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (existingByEmail.length > 0) {
      const updated = await db
        .update(users)
        .set({
          uid,
          lastLoginAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(users.id, existingByEmail[0].id))
        .returning();
      return updated[0];
    }

    const [{ count }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(users);

    const assignedRole: UserRole = count === 0 ? 'SUPER_ADMIN' : 'SALES_ENGINEER';

    const result = await db
      .insert(users)
      .values({
        uid,
        email: normalizedEmail,
        fullName: fullName || normalizedEmail.split('@')[0],
        role: assignedRole,
        lastLoginAt: new Date(),
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: normalizedEmail,
          lastLoginAt: new Date(),
          updatedAt: new Date(),
        },
      })
      .returning();

    return result[0];
  } catch (error) {
    console.error('Database query failed in getOrCreateFirebaseUser:', error);
    throw new Error('Failed to synchronize user account. Please try again.', {
      cause: error,
    });
  }
}

export async function findUserByEmail(email: string) {
  try {
    const result = await db
      .select()
      .from(users)
      .where(eq(users.email, email.trim().toLowerCase()))
      .limit(1);
    return result[0] ?? null;
  } catch (error) {
    console.error('Database query failed in findUserByEmail:', error);
    throw new Error('Unable to look up user account.', { cause: error });
  }
}

export async function findUserById(id: number) {
  try {
    const result = await db.select().from(users).where(eq(users.id, id)).limit(1);
    return result[0] ?? null;
  } catch (error) {
    console.error('Database query failed in findUserById:', error);
    throw new Error('Unable to fetch user record.', { cause: error });
  }
}

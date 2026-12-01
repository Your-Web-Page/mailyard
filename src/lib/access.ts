import type { Access, FieldAccess } from 'payload'

/** Any signed-in teammate of the workspace. */
export const authenticated: Access = ({ req }) => Boolean(req.user)

/** First accounts are admins; used for destructive workspace actions. */
export const adminOnly: Access = ({ req }) => req.user?.role === 'admin'

/** Admins may manage anyone; a member may only read or edit their own record. */
export const adminOnlyField: FieldAccess = ({ req }) => req.user?.role === 'admin'

export const adminOrSelf: Access = ({ req }) => {
  if (!req.user) return false
  if (req.user.role === 'admin') return true
  return { id: { equals: req.user.id } }
}

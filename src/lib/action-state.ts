export type ActionState = {
  ok: boolean
  error?: string
  message?: string
  token?: string
  id?: string
}

export const initialActionState: ActionState = { ok: false }

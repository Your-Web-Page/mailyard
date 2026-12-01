import styles from './admin.module.css'

/** `admin.components.graphics.Logo` — shown in the admin nav and login screen. */
export function Logo() {
  return (
    <span className={styles.brand}>
      <span className={styles.brandMark} aria-hidden>
        M
      </span>
      <span className={styles.brandName}>Mailyard</span>
    </span>
  )
}

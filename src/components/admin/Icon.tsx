import styles from './admin.module.css'

/** `admin.components.graphics.Icon` — compact mark for small admin surfaces. */
export function Icon() {
  return (
    <span className={styles.iconMark} aria-hidden>
      M
    </span>
  )
}

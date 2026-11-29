import 'dotenv/config'
import { openDatabase } from './db.js'
import { createAdmin, updateAdminPassword } from './auth.js'

const [cmd, username, password] = process.argv.slice(2)

if (!cmd || !username || !password || !['add', 'passwd'].includes(cmd)) {
  console.error('Penggunaan:')
  console.error('  npm run admin:add -- <username> <password>')
  console.error('  npm run admin:passwd -- <username> <password>')
  process.exit(1)
}

const db = await openDatabase()

try {
  if (cmd === 'add') {
    const user = await createAdmin(db, username, password)
    console.log(`Admin "${user}" berhasil ditambahkan.`)
  } else {
    const user = await updateAdminPassword(db, username, password)
    console.log(`Password admin "${user}" berhasil diperbarui.`)
  }
} catch (err) {
  console.error('Gagal:', err.message)
  process.exit(1)
} finally {
  db.close()
}

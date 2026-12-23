// Vercel function: serves the Express API from apps/api.
// `npm run build:vercel` compiles apps/api/dist before this file is bundled.
import api from '../../api/dist/app.js'

export default api.default

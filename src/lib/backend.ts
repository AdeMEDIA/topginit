import { createClient } from '@supabase/supabase-js'
import { resolveBackendConfig } from './backendConfig'

const config = resolveBackendConfig(import.meta.env)
export const backendConfigurationError = config.error
export const backendConfigured = config.configured
export const localPreview = import.meta.env.DEV && !config.hasConfiguration
export const supabase = backendConfigured ? createClient(config.url, config.key) : null

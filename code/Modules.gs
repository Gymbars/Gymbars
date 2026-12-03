/**
 * Modules.gs — Acciones del sistema de gestión expuestas al panel (vía gbApi).
 *
 * Api.gs llama a gbModuleActions_ y mezcla este registro con el del sitio web.
 * Cada acción declara qué roles pueden usarla; las funciones son privadas, así que
 * el navegador solo puede llegar a ellas a través de gbApi (que valida el rol).
 *
 *   ADMIN  solo administradores (dinero, bajas, configuración)
 *   ANY    administradores y entrenadores
 */
function gbModuleActions_(ADMIN, ANY) {
  return {
    // --- Idiomas ---
    adminI18nGet:            { roles: ADMIN, fn: adminI18nGet_ },
    adminI18nSaveLanguage:   { roles: ADMIN, fn: adminI18nSaveLanguage_ },
    adminI18nDeleteLanguage: { roles: ADMIN, fn: adminI18nDeleteLanguage_ },
    adminI18nSaveText:       { roles: ADMIN, fn: adminI18nSaveText_ },
    adminI18nAuto:           { roles: ADMIN, fn: adminI18nAuto_ },

    // --- Miembros ---
    'members.search':       { roles: ANY,   fn: gbMembersSearch_ },
    'members.get':          { roles: ANY,   fn: gbMemberGet_ },
    'members.save':         { roles: ANY,   fn: gbMemberSave_ },
    'members.setStatus':    { roles: ANY,   fn: gbMemberSetStatus_ },
    'members.delete':       { roles: ADMIN, fn: gbMemberDelete_ },

    // --- Pagos (dinero: solo Admin) ---
    'payments.register':    { roles: ADMIN, fn: gbPaymentRegisterApi_ },
    'payments.void':        { roles: ADMIN, fn: gbPaymentVoid_ },

    // --- Medidas y evaluaciones ---
    'measurements.prefill':  { roles: ANY, fn: gbMeasurementPrefill_ },
    'measurements.register': { roles: ANY, fn: gbMeasurementRegister_ },
    'measurements.remove':   { roles: ANY, fn: gbMeasurementRemove_ },
    'evaluations.catalog':   { roles: ANY, fn: gbEvaluationCatalog_ },
    'evaluations.register':  { roles: ANY, fn: gbEvaluationRegister_ },
    'evaluations.remove':    { roles: ANY, fn: gbEvaluationRemove_ },

    // --- Mensajes ---
    'messages.list':         { roles: ANY,   fn: gbMessagesList_ },
    'messages.queue':        { roles: ANY,   fn: gbMessageQueueApi_ },
    'messages.markSent':     { roles: ANY,   fn: gbMessageMarkSent_ },
    'messages.discard':      { roles: ANY,   fn: gbMessageDiscard_ },
    'messages.bulkStatus':   { roles: ANY,   fn: gbMessagesBulkStatus_ },
    'messages.retryEmail':   { roles: ANY,   fn: gbMessageRetryEmail_ },
    'templates.list':        { roles: ADMIN, fn: gbTemplatesList_ },
    'templates.save':        { roles: ADMIN, fn: gbTemplateSave_ },

    // --- Automatización (recordatorios, inactividad) ---
    'automation.status':     { roles: ADMIN, fn: gbAutomationStatus_ },
    'automation.setEnabled': { roles: ADMIN, fn: gbAutomationSetEnabled_ },
    'automation.install':    { roles: ADMIN, fn: gbInstallTriggersApi_ },
    'automation.run':        { roles: ADMIN, fn: gbAutomationRunApi_ },
    'automation.review':     { roles: ADMIN, fn: gbReviewStates_ },
    'members.bulkStatus':    { roles: ADMIN, fn: gbMembersBulkStatus_ },

    // --- Asistencia y dispositivos (tablet con QR) ---
    'attendance.manual':     { roles: ANY,   fn: gbAttendanceManual_ },
    'attendance.today':      { roles: ANY,   fn: gbAttendanceToday_ },
    'attendance.history':    { roles: ANY,   fn: gbAttendanceHistory_ },
    'attendance.setStart':   { roles: ADMIN, fn: gbAttendanceSetStart_ },
    'devices.list':          { roles: ADMIN, fn: gbDevicesList_ },
    'devices.createPairing': { roles: ADMIN, fn: gbDevicePairingCreate_ },
    'devices.revoke':        { roles: ADMIN, fn: gbDeviceRevoke_ },

    // --- Carnet / pase de Wallet ---
    'wallet.carnet':         { roles: ANY,   fn: gbCarnetInfo_ },
    'wallet.check':          { roles: ADMIN, fn: gbWalletCheck_ },

    // --- Progreso (panorama del día) ---
    'progress.overview':     { roles: ANY,   fn: gbProgressOverview_ },
    'progress.archiveStale': { roles: ADMIN, fn: gbArchiveStale_ },

    // --- Ranking, retos y visitantes por día ---
    'rankings.attendance':   { roles: ANY,   fn: gbAttendanceRankingApi_ },
    'challenges.list':       { roles: ANY,   fn: gbChallengesList_ },
    'challenges.get':        { roles: ANY,   fn: gbChallengeGet_ },
    'challenges.save':       { roles: ANY,   fn: gbChallengeSave_ },
    'challenges.setStatus':  { roles: ANY,   fn: gbChallengeSetStatus_ },
    'challenges.delete':     { roles: ADMIN, fn: gbChallengeDelete_ },
    'challenges.addScore':   { roles: ANY,   fn: gbChallengeAddScore_ },
    'challenges.removeScore':{ roles: ANY,   fn: gbChallengeRemoveScore_ },
    'dropins.people':        { roles: ANY,   fn: gbDropinPeople_ },
    'dropins.register':      { roles: ANY,   fn: gbDropinRegister_ },
    'dropins.remove':        { roles: ADMIN, fn: gbDropinRemove_ },

    // --- Finanzas, productos, ventas y gastos ---
    'finances.overview':     { roles: ANY,   fn: gbFinancesOverview_ },
    'finances.bulkRemove':   { roles: ANY,   fn: gbFinancesBulkRemove_ },
    'products.list':         { roles: ANY,   fn: gbProductsList_ },
    'products.save':         { roles: ANY,   fn: gbProductSave_ },
    'products.setStatus':    { roles: ANY,   fn: gbProductSetStatus_ },
    'products.bulkStatus':   { roles: ANY,   fn: gbProductsBulkStatus_ },
    'products.delete':       { roles: ANY,   fn: gbProductDelete_ },
    'sales.register':        { roles: ANY,   fn: gbSaleRegister_ },
    'sales.remove':          { roles: ANY,   fn: gbSaleRemove_ },
    'expenses.register':     { roles: ANY,   fn: gbExpenseRegister_ },
    'expenses.remove':       { roles: ANY,   fn: gbExpenseRemove_ },

    // --- Configuración ---
    'config.get':            { roles: ADMIN, fn: gbConfigGetApi_ },
    'config.set':            { roles: ADMIN, fn: gbConfigSetApi_ },
    'config.setMany':        { roles: ADMIN, fn: gbConfigSetManyApi_ },
    'settings.overview':     { roles: ADMIN, fn: gbSettingsOverview_ }
  };
}

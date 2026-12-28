// Arayüze sadece izin verdiğimiz fonksiyonları açar (güvenlik için).
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('api', {
  // Yapay zekâ motoru
  status: () => ipcRenderer.invoke('ai:status'),
  models: () => ipcRenderer.invoke('ai:models'),
  chat: (req) => ipcRenderer.invoke('ai:chat', req),
  stop: (requestId) => ipcRenderer.invoke('ai:stop', requestId),
  urgent: (text) => ipcRenderer.invoke('ai:acil', text),
  warmup: (model) => ipcRenderer.invoke('ai:warmup', model),
  onChunk: (fn) => ipcRenderer.on('chat:chunk', (_e, d) => fn(d)),
  onDone: (fn) => ipcRenderer.on('chat:done', (_e, d) => fn(d)),
  onError: (fn) => ipcRenderer.on('chat:error', (_e, d) => fn(d)),

  // İnternetten bakma (izinle)
  webSettings: () => ipcRenderer.invoke('web:settings'),
  setWebMode: (mode) => ipcRenderer.invoke('web:set-mode', mode),
  answerWeb: (requestId, answer) => ipcRenderer.invoke('web:answer', { requestId, answer }),
  openSource: (url) => ipcRenderer.invoke('web:open', url),
  onWeb: (fn) => ipcRenderer.on('chat:web', (_e, d) => fn(d)),

  // Uyumluluk raporu ve model indirme
  hardwareReport: () => ipcRenderer.invoke('hw:report'),
  pullModel: (model) => ipcRenderer.invoke('ai:pull', model),
  cancelPull: () => ipcRenderer.invoke('ai:pull-cancel'),
  onPullProgress: (fn) => ipcRenderer.on('pull:progress', (_e, d) => fn(d)),

  // Fotoğraf üretme
  imageStatus: () => ipcRenderer.invoke('img:status'),
  generateImage: (req) => ipcRenderer.invoke('img:generate', req),
  getImage: (id) => ipcRenderer.invoke('img:get', id),
  saveCode: (req) => ipcRenderer.invoke('code:save', req),
  logError: (e) => ipcRenderer.send('hata:yaz', e),
  problemPreview: (text) => ipcRenderer.invoke('sorun:hazirla', text),
  problemSend: (req) => ipcRenderer.invoke('sorun:gonder', req),
  problemSave: (req) => ipcRenderer.invoke('sorun:kaydet', req),
  saveImage: (req) => ipcRenderer.invoke('img:save', req),
  pullImageModel: (model) => ipcRenderer.invoke('img:pull', model),
  cancelImagePull: () => ipcRenderer.invoke('img:pull-cancel'),
  onImageProgress: (fn) => ipcRenderer.on('img:progress', (_e, d) => fn(d)),

  // Sohbet geçmişi
  listChats: () => ipcRenderer.invoke('chats:list'),
  loadChat: (id) => ipcRenderer.invoke('chats:load', id),
  saveChat: (chat) => ipcRenderer.invoke('chats:save', chat),
  deleteChat: (id) => ipcRenderer.invoke('chats:delete', id),
  searchChats: (query) => ipcRenderer.invoke('chats:search', query),
  exportChat: (id) => ipcRenderer.invoke('chats:export', id),
  exportFeedback: () => ipcRenderer.invoke('feedback:export'),
  feedbackSettings: () => ipcRenderer.invoke('feedback:settings'),
  setFeedbackMode: (mode) => ipcRenderer.invoke('feedback:set-mode', mode),
  canSendFeedback: (item) => ipcRenderer.invoke('feedback:can-send', item),
  sendFeedback: (item) => ipcRenderer.invoke('feedback:send', item),

  // Belgeyle konuşma: belge seç ve oku (dosya bu bilgisayardan çıkmaz)
  // Sesli konuşma (ses bu bilgisayarda yazıya çevrilir)
  voiceStatus: () => ipcRenderer.invoke('voice:status'),
  pullVoice: () => ipcRenderer.invoke('voice:pull'),
  cancelVoicePull: () => ipcRenderer.invoke('voice:pull-cancel'),
  transcribe: (wav) => ipcRenderer.invoke('voice:transcribe', wav),
  onVoiceProgress: (fn) => ipcRenderer.on('voice:progress', (_e, d) => fn(d)),
  // Onaylı dosya ajanı
  agentPick: () => ipcRenderer.invoke('agent:pick'),
  agentPlan: (req) => ipcRenderer.invoke('agent:plan', req),
  agentApply: (id) => ipcRenderer.invoke('agent:apply', id),
  agentUndo: (id) => ipcRenderer.invoke('agent:undo', id),
  agentOpen: (id) => ipcRenderer.invoke('agent:open', id),
  nextQuiz: (req) => ipcRenderer.invoke('quiz:next', req), // sınav modu: sıradaki soru
  openDoc: (file) => ipcRenderer.invoke('doc:open', file),
  filePath: (file) => webUtils.getPathForFile(file), // sürükle-bırak edilen dosyanın yolu

  appVersion: () => ipcRenderer.invoke('app:version'),

  // Uygulama güncellemesi
  updateState: () => ipcRenderer.invoke('update:state'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  postponeUpdate: () => ipcRenderer.invoke('update:postpone'),
  onUpdate: (fn) => ipcRenderer.on('update:state', (_e, d) => fn(d)),
});

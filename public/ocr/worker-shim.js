/* Serves the bundled English language data to the OCR worker from this app's own files
   (shipped as base64 text, since the host serves text but not .gz), then loads the real worker. */
(function () {
  var realFetch = self.fetch.bind(self)
  var base = self.location.href.replace(/[^/]*$/, '')
  self.fetch = function (url, opts) {
    var u = String(url)
    if (/\/eng\.traineddata(\.gz)?$/.test(u)) {
      return realFetch(base + 'eng.traineddata.txt')
        .then(function (r) { return r.text() })
        .then(function (t) {
          var bin = atob(t.trim())
          var out = new Uint8Array(bin.length)
          for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
          return new Response(out, { status: 200 })
        })
    }
    return realFetch(url, opts)
  }
  importScripts(base + 'worker.min.js')
})()

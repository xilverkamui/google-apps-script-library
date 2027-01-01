const AUTO_ARCHIVE_START = Date.now();
const AUTO_ARCHIVE_BUDGET_MS = 4.5 * 60 * 1000; // stop before the 6-minute limit

/**
 * Archives email threads in Gmail based on specified criteria.
 *
 * Processes up to 500 threads per call and stops cleanly when the time budget,
 * shared by all calls in the same execution, is used up. The next run picks up
 * whatever is left.
 *
 * Example: autoArchiveHelper('MyLabel', 30);
 * This will archive email threads that have the label 'MyLabel' and are older than 30 days.
 *
 * @param {string} labelName - The name of the label to search for.
 * @param {number} numDays - The number of days before which the email threads should be older (whole number, 1 or more).
 * @return {number} The number of threads archived.
 */
function autoArchiveHelper(labelName, numDays) {
  if (!labelName || !Number.isInteger(Number(numDays)) || Number(numDays) < 1) {
    throw new Error(`Invalid input: label="${labelName}", numDays=${numDays}`);
  }
  const outOfTime = () => Date.now() - AUTO_ARCHIVE_START > AUTO_ARCHIVE_BUDGET_MS;
  if (outOfTime()) {
    console.warn(`[${labelName}] skipped: time budget used up`);
    return 0;
  }

  const t0 = Date.now();
  const query = `is:inbox -is:important label:${labelName} older_than:${numDays}d`;
  const threads = retryOnce_(() => GmailApp.search(query, 0, 500));
  const searchMs = Date.now() - t0;

  let archived = 0;
  while (archived < threads.length && !outOfTime()) {
    const batch = threads.slice(archived, archived + 50);
    retryOnce_(() => GmailApp.moveThreadsToArchive(batch));
    archived += batch.length;
  }
  console.log(`[${labelName}] archived ${archived}/${threads.length}, ` +
    `search ${searchMs} ms, total ${Date.now() - t0} ms`);
  return archived;
}

/**
 * Runs fn and retries it once after 3 seconds if it throws.
 *
 * @param {Function} fn - The function to run.
 * @return {*} The result of fn.
 */
function retryOnce_(fn) {
  try {
    return fn();
  } catch (e) {
    console.warn(`Retrying after: ${e.message}`);
    Utilities.sleep(3000);
    return fn();
  }
}

function getEmailLinks(labelName = "inbox", params = {moveToArchive:true, excludeUnsubscribe:false, moveToTrash:false}) {
  let query = "is:inbox label:" + labelName;   // Mendapatkan semua email dengan label "ptr" dan masih berada di inbox
  let threads = GmailApp.search(query,0,20); 
  let links = []; // Membuat array untuk menyimpan semua link yang ditemukan
  Logger.log(params);
  
  for (let i = 0; i < threads.length; i++) {
    let messages = threads[i].getMessages(); // Mendapatkan semua pesan dalam satu thread
    
    for (let j = 0; j < messages.length; j++) {
      let body = messages[j].getPlainBody(); // Mendapatkan isi email dalam format teks biasa
      
      // Mencari link dalam body email menggunakan ekspresi reguler
      let urls;
      if (params.excludeUnsubscribe)
        urls = body.match(/https?:\/\/(?!.*unsubscribe)\S+(?<!unsubscribe)/gi);
      else
        urls = body.match(/https?:\/\/\S+/gi);      
      
      // Menambahkan link yang ditemukan ke dalam array
      if (urls) {
        for (let k = 0; k < urls.length; k++) {      
          // Menambahkan langkah untuk mengunjungi halaman URL yang ditemukan
          Logger.log("Subject: %s", threads[i].getFirstMessageSubject());
          Logger.log("URL: %s", urls[k]);
          links.push(urls[k]);
          //let statusCode = response.getResponseCode();
        }
      }
      
      // Arsipkan email setelah semua tindakan selesai dilakukan
      if (params.moveToArchive)  threads[i].moveToArchive();
      if (params.moveToTrash) threads[i].moveToTrash();
    }
  }
  return links;
}
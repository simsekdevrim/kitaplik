/**
 * Sanal Kütüphane - Google Drive Klasör Okuyucu (Google Apps Script)
 * 
 * Bu betik, belirttiğiniz Google Drive klasöründeki alt klasörleri (kategorileri)
 * ve içlerindeki tüm PDF dosyalarını JSON formatında döndürür.
 * 
 * Kurulum:
 * 1. https://script.google.com adresine gidin ve "Yeni Proje" oluşturun.
 * 2. Bu dosyanın tüm içeriğini editöre yapıştırın.
 * 3. Sağ üstten "Dağıt (Deploy)" -> "Yeni dağıtım (New deployment)" seçin.
 * 4. Tür olarak "Web uygulaması (Web app)" seçin.
 * 5. "Yürütme şekli (Execute as)": "Ben (Me)"
 *    "Erişimi olan kişiler (Who has access)": "Herkes (Anyone)" olarak ayarlayın.
 * 6. Dağıtıp verilen Web App URL'sini Sanal Kütüphane arayüzündeki "Drive Bağla" penceresine yapıştırın.
 */

const DEFAULT_FOLDER_ID = '1DJVEc0IAhdboop6Wcu2WsycxMFijOmwQ';

function doGet(e) {
  try {
    const params = (e && e.parameter) ? e.parameter : {};
    // Güvenlik: yalnızca E-Kitap Arşivi okunur; dışarıdan gelen folderId yok sayılır
    const folderId = DEFAULT_FOLDER_ID;
    const rootFolder = DriveApp.getFolderById(folderId);

    const books = [];
    const categorySet = new Set();

    // Kök klasördeki PDF'ler (varsa "Genel" kategorisine alınır)
    collectPdfsInFolder(rootFolder, 'Genel', books, categorySet, true);

    // Alt klasörleri kategori olarak tara (iç içe alt klasörler desteklenir)
    const subFolders = rootFolder.getFolders();
    while (subFolders.hasNext()) {
      const sub = subFolders.next();
      scanFolderRecursive(sub, sub.getName(), books, categorySet);
    }

    // Kategorileri alfabetik sırala ("Genel" varsa en sona koy)
    const categories = Array.from(categorySet).sort((a, b) => {
      if (a === 'Genel') return 1;
      if (b === 'Genel') return -1;
      return a.localeCompare(b, 'tr');
    });

    // Kitapları kategori ve başlığa göre sırala
    books.sort((a, b) => a.title.localeCompare(b.title, 'tr'));

    const payload = {
      ok: true,
      folderId: folderId,
      folderName: rootFolder.getName(),
      syncedAt: new Date().toISOString(),
      totalBooks: books.length,
      categories: categories,
      books: books
    };

    return ContentService
      .createTextOutput(JSON.stringify(payload))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    const errorPayload = {
      ok: false,
      error: err && err.message ? err.message : String(err)
    };
    return ContentService
      .createTextOutput(JSON.stringify(errorPayload))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function scanFolderRecursive(folder, categoryPath, books, categorySet) {
  collectPdfsInFolder(folder, categoryPath, books, categorySet, false);

  const children = folder.getFolders();
  while (children.hasNext()) {
    const child = children.next();
    const nextPath = categoryPath + ' / ' + child.getName();
    scanFolderRecursive(child, nextPath, books, categorySet);
  }
}

function collectPdfsInFolder(folder, categoryName, books, categorySet, isRoot) {
  const files = folder.getFiles();
  let addedAny = false;

  while (files.hasNext()) {
    const file = files.next();
    const mime = file.getMimeType();
    const name = file.getName();

    if (mime === MimeType.PDF || /\.pdf$/i.test(name)) {
      const id = file.getId();
      const cleanTitle = name.replace(/\.pdf$/i, '').replace(/[_]+/g, ' ').trim();

      books.push({
        id: id,
        title: cleanTitle || name,
        fileName: name,
        category: categoryName,
        sizeBytes: file.getSize(),
        updatedAt: file.getLastUpdated().toISOString(),
        previewUrl: 'https://drive.google.com/file/d/' + id + '/preview',
        viewUrl: 'https://drive.google.com/file/d/' + id + '/view',
        downloadUrl: 'https://drive.google.com/uc?export=download&id=' + id,
        thumbnailUrl: 'https://drive.google.com/thumbnail?id=' + id + '&sz=w600'
      });
      addedAny = true;
    }
  }

  if (addedAny || !isRoot) {
    categorySet.add(categoryName);
  }
}

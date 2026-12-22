const get = (id) => document.getElementById(id);
const connect = get('connect');
const editor = get('editor');
const category = get('category');
const notice = get('notice');
const publish = get('publish');
const keys = ['brand', 'digital', 'motion', 'about'];
let connection;
let works;
let sha;

function encode(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

async function request(target, options = {}) {
  const response = await fetch(target.url, {
    ...options,
    headers: {
      Authorization: 'Bearer ' + target.token,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json'
    }
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(response.status === 409
      ? '仓库内容已更新。请先记录当前未发布的修改，再重新连接。'
      : 'GitHub 返回 ' + response.status + '，请检查仓库、分支和令牌权限。');
  }
  return data;
}

function render() {
  const list = works[category.value];
  get('entries').replaceChildren(...list.map((entry, index) => {
    const row = document.createElement('fieldset');
    row.innerHTML = '<legend></legend><label>标题<input></label><label>简介<textarea rows="3"></textarea></label><label>作品链接<input type="url" placeholder="https://"></label><label>封面或头像<input type="file" accept="image/jpeg,image/png,image/webp"></label><img hidden alt="封面预览"><button type="button">上移</button><button type="button">清除图片</button><button type="button">下架</button>';
    row.querySelector('legend').textContent = '第 ' + (index + 1) + ' 项';
    const [name, url, file] = row.querySelectorAll('input');
    const description = row.querySelector('textarea');
    const image = row.querySelector('img');
    const [up, clear, remove] = row.querySelectorAll('button');
    for (const [field, key] of [[name, 'name'], [description, 'description'], [url, 'url']]) {
      field.value = entry[key] || '';
      field.oninput = () => { entry[key] = field.value; };
    }
    if (entry.award || entry.prize) {
      for (const [key, label] of [['award', '赛事'], ['prize', '奖项']]) {
        const field = document.createElement('label');
        field.textContent = label;
        const input = document.createElement('input');
        input.value = entry[key] || '';
        input.oninput = () => { entry[key] = input.value; };
        field.append(input);
        row.insertBefore(field, up);
      }
    }
    if (entry.cover) {
      image.src = entry.cover;
      image.hidden = false;
    }
    file.onchange = async () => {
      const selected = file.files[0];
      if (!selected) return;
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(selected.type) || selected.size > 180000) {
        notice.textContent = '请选择 180 KB 以内的 JPG、PNG 或 WebP 图片。';
        return;
      }
      entry.cover = 'data:' + selected.type + ';base64,' + encode(new Uint8Array(await selected.arrayBuffer()));
      if (image.isConnected) {
        image.src = entry.cover;
        image.hidden = false;
      }
      notice.textContent = '图片已加入草稿。';
    };
    up.disabled = index === 0;
    up.onclick = () => {
      list.splice(index - 1, 0, list.splice(index, 1)[0]);
      render();
    };
    clear.onclick = () => {
      delete entry.cover;
      render();
    };
    remove.onclick = () => {
      list.splice(index, 1);
      render();
    };
    return row;
  }));
}

connect.onsubmit = async (event) => {
  event.preventDefault();
  const data = new FormData(connect);
  const branch = data.get('branch').trim();
  const target = {
    branch,
    token: data.get('token').trim(),
    url: 'https://api.github.com/repos/' + data.get('repo') + '/contents/prototype/works.json'
  };
  const button = connect.querySelector('button');
  button.disabled = true;
  try {
    const file = await request({...target, url: target.url + '?ref=' + encodeURIComponent(branch)});
    const decoded = new TextDecoder().decode(Uint8Array.from(atob(file.content), (char) => char.charCodeAt(0)));
    const parsed = JSON.parse(decoded);
    works = Object.fromEntries(keys.map((key) => [key, parsed[key] || []]));
    connection = target;
    sha = file.sha;
    connect.hidden = true;
    connect.elements.token.value = '';
    editor.hidden = false;
    render();
    notice.textContent = '已载入仓库内容。';
  } catch (error) {
    notice.textContent = error.message;
  } finally {
    button.disabled = false;
  }
};

category.onchange = render;
get('add').onclick = () => {
  works[category.value].push({name: '', description: ''});
  render();
  get('entries').lastElementChild.querySelector('input').focus();
};

publish.onclick = async () => {
  if (Object.values(works).flat().some((entry) => !entry.name.trim())) {
    notice.textContent = '请为每项作品填写标题。';
    return;
  }
  const bytes = new TextEncoder().encode(JSON.stringify(works, null, 2) + '\n');
  if (bytes.length > 750000) {
    notice.textContent = '图片总量过大，请压缩封面后再发布。';
    return;
  }
  publish.disabled = true;
  try {
    const data = await request(connection, {
      method: 'PUT',
      body: JSON.stringify({
        message: 'Update portfolio works',
        content: encode(bytes),
        sha,
        branch: connection.branch
      })
    });
    sha = data.content.sha;
    notice.textContent = '已保存到 GitHub。GitHub Pages 部署完成后，网站会显示更新。';
  } catch (error) {
    notice.textContent = error.message;
  } finally {
    publish.disabled = false;
  }
};

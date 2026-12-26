const groups = { wei: "魏", shu: "蜀", wu: "吴", qun: "群" };
const escape = text => String(text).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const detail = (title, body) => `<details><summary>${escape(title)}</summary><div class="detail-body">${body}</div></details>`;
// 规则稿仅支持安全的展示子集；所有原文先转义，不接受原始 HTML。
function renderRules(text) {
	const inline = text => escape(text).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
	return text
		.split(/\n\s*\n/)
		.map(block => {
			if (/^#{2,4} /.test(block)) return `<h4>${inline(block.replace(/^#{2,4} /, ""))}</h4>`;
			if (block.startsWith("|")) {
				const rows = block.split("\n").filter(row => !/^\|[\s:|-]+\|$/.test(row));
				return `<div class="rule-table"><table>${rows
					.map(
						row =>
							`<tr>${row
								.split("|")
								.slice(1, -1)
								.map(cell => `<td>${inline(cell.trim())}</td>`)
								.join("")}</tr>`
					)
					.join("")}</table></div>`;
			}
			return `<p class="rule-paragraph">${inline(block)}</p>`;
		})
		.join("");
}
let activeAudio;
document.addEventListener(
	"play",
	event => {
		if (!(event.target instanceof HTMLAudioElement)) return;
		if (activeAudio && activeAudio !== event.target) activeAudio.pause();
		activeAudio = event.target;
	},
	true
);

try {
	const response = await fetch("./data.json", { cache: "no-cache" });
	if (!response.ok) throw new Error(`HTTP ${response.status}`);
	const { characters, skills, voices, content, overview, version, artRevision } = await response.json();
	document.querySelector("#edition").textContent = `VOL. ${version} / 十二武将 / 四方势力 / 91 条配音`;
	const roster = document.querySelector("#characters");
	roster.innerHTML = characters
		.map((character, index) => {
			const { id, name, title, group, hp, portrait } = character;
			const rules = content.characters[id];
			const branches = voices[id.replace(/^xxtp_/, "")];
			const voiceList = Object.entries(branches)
				.flatMap(([branch, texts]) =>
					texts.map((text, i) => {
						const skill = skills[`xxtp_${branch.split("_")[0]}`]?.name ?? branch.split("_")[0];
						const label = branch === "die" ? "阵亡" : `${skill} · ${branch}`;
						const path = `./audio/${branch === "die" ? "die" : "skill"}/${id}_${branch}_${String(i + 1).padStart(2, "0")}.mp3`;
						return `<div class="voice"><span class="voice-label">${escape(label)}</span><p>${escape(text)}</p><audio controls preload="none" src="${escape(path)}" aria-label="${escape(`${name} ${label} ${i + 1}：${text}`)}"></audio></div>`;
					})
				)
				.join("");
			const extra = id === "xxtp_guanyu" ? ["xxtp_mashu", "xxtp_wusheng"] : id === "xxtp_yuanshu" ? ["xxtp_benghuai"] : id === "xxtp_lijue_guosi" ? ["xxtp_luanwu"] : [];
			const skillText = ids => ids.map(skillId => `<section class="skill"><h4>${escape(skills[skillId].name)}</h4><p>${escape(skills[skillId].description)}</p></section>`).join("");
			return `<article class="character" data-group="${group}" id="${id}">
			<a class="portrait" href="./portraits/${escape(artRevision)}/${escape(portrait)}" target="_blank" rel="noopener" aria-label="查看${escape(name)}完整立绘（新窗口）"><img src="./portraits/${escape(artRevision)}/${escape(portrait)}" alt="${escape(name)}完整立绘" loading="lazy" width="1024" height="1536"><span class="portrait-note">点击查看原画 ↗</span></a>
			<div class="character-copy"><div class="character-meta"><span class="faction ${group}">${groups[group]}</span><span>${String(index + 1).padStart(2, "0")} / ${escape(title)}</span><span class="hp" aria-label="${hp}点体力">${"●".repeat(hp)} <small>${hp} 体力</small></span></div>
			<h3><span class="prefix">下</span>${escape(name)}<a class="permalink" href="#${id}" aria-label="${escape(name)}永久链接">#</a></h3>
			<div class="skills">${skillText(character.skills)}</div>
			${extra.length ? detail("获得／引用的技能", skillText(extra)) : ""}
			${detail("规则集 · 结算细则", rules.rules.map(rule => `<p>${escape(rule)}</p>`).join("") + renderRules(rules.fullRules))}
			${detail("FAQ · 常见裁定", rules.faq.map(([q, a]) => `<h4>${escape(q)}</h4><p>${escape(a)}</p>`).join(""))}
			${detail(`语音试听 · ${Object.values(branches).flat().length} 条`, voiceList)}
			</div></article>`;
		})
		.join("");
	document.querySelector("#faq").innerHTML = detail("设计思路与规则通则", renderRules(overview)) + content.faq.map(([q, a]) => detail(q, `<p>${escape(a)}</p>`)).join("");
	let selected = "all";
	document.querySelector("#filters").innerHTML = Object.entries({ all: "全部", ...groups })
		.map(([key, label]) => `<button type="button" data-filter="${key}" aria-pressed="${key === "all"}">${label}</button>`)
		.join("");
	function filter() {
		const query = document.querySelector("#search").value.trim().toLowerCase();
		let count = 0;
		for (const character of characters) {
			const card = document.getElementById(character.id);
			const text = [character.name, character.title, character.id, ...character.skills.map(id => `${skills[id].name} ${skills[id].description}`)].join(" ").toLowerCase();
			card.hidden = (selected !== "all" && selected !== character.group) || !text.includes(query);
			if (card.hidden) card.querySelectorAll("audio").forEach(audio => audio.pause());
			else count++;
		}
		document.querySelector("#count").textContent = `${String(count).padStart(2, "0")} / 12 名武将`;
		document.querySelector("#empty").hidden = count !== 0;
	}
	document.querySelector("#filters").addEventListener("click", event => {
		const button = event.target.closest("button");
		if (!button) return;
		selected = button.dataset.filter;
		document.querySelectorAll("[data-filter]").forEach(item => item.setAttribute("aria-pressed", String(item === button)));
		filter();
	});
	document.querySelector("#search").addEventListener("input", filter);
	roster.addEventListener(
		"toggle",
		event => {
			if (event.target instanceof HTMLDetailsElement && !event.target.open) event.target.querySelectorAll("audio").forEach(audio => audio.pause());
		},
		true
	);
	filter();
	if (location.hash) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
} catch (error) {
	document.querySelector("#characters").textContent = "图鉴加载失败，请刷新重试，或前往 GitHub 查看原始资料。";
	console.error(error);
}

<?php
// Лайки новогоднего коллажа: рейтинг хранится в likes-data.json рядом с этим файлом
// (т.е. рядом с кодом сайта). GET  ?uid=... -> {counts:{фото:число}, mine:[фото...]}
// POST name=..., uid=..., on=1|0        -> поставить/снять лайк (1 пользователь = 1 лайк на фото)
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

$store = __DIR__ . '/likes-data.json';
$uid = substr(preg_replace('/[^A-Za-z0-9_-]/', '', $_REQUEST['uid'] ?? ''), 0, 64);
$name = substr(basename((string)($_POST['name'] ?? '')), 0, 120);

$fp = fopen($store, 'c+');
if (!$fp) { http_response_code(500); echo '{"error":"storage"}'; exit; }
flock($fp, LOCK_EX);
$raw = stream_get_contents($fp);
$data = json_decode($raw, true);
if (!is_array($data) || !isset($data['counts'])) $data = ['counts' => [], 'mine' => []];

if ($_SERVER['REQUEST_METHOD'] === 'POST' && $uid !== '' && $name !== '') {
    $on = ($_POST['on'] ?? '') === '1';
    $mine = is_array($data['mine'][$uid] ?? null) ? $data['mine'][$uid] : [];
    if ($on && !in_array($name, $mine, true)) {
        $mine[] = $name;
        $data['counts'][$name] = ($data['counts'][$name] ?? 0) + 1;
    } elseif (!$on && in_array($name, $mine, true)) {
        $mine = array_values(array_diff($mine, [$name]));
        $data['counts'][$name] = max(0, ($data['counts'][$name] ?? 1) - 1);
    }
    $data['mine'][$uid] = $mine;
    rewind($fp);
    ftruncate($fp, 0);
    fwrite($fp, json_encode($data, JSON_UNESCAPED_UNICODE));
}

$mine = $uid !== '' && isset($data['mine'][$uid]) && is_array($data['mine'][$uid]) ? $data['mine'][$uid] : [];
flock($fp, LOCK_UN);
fclose($fp);
echo json_encode(['counts' => $data['counts'], 'mine' => $mine], JSON_UNESCAPED_UNICODE);

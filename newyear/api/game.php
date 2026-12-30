<?php
// Профиль игрока и рейтинг попаданий снежками в купон.
// Хранится в game-data.json рядом с этим файлом (рядом с кодом сайта).
// GET  ?uid=...        -> {me:{name,surname,city,hits}, top:[{name,surname,city,hits}...]} (топ-10)
// POST act=profile ... -> сохранить имя/фамилию/город
// POST act=hit         -> +1 попадание (не чаще раза в 2 сек на игрока)
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

$store = __DIR__ . '/game-data.json';
$uid = substr(preg_replace('/[^A-Za-z0-9_-]/', '', $_REQUEST['uid'] ?? ''), 0, 64);

$fp = fopen($store, 'c+');
if (!$fp) { http_response_code(500); echo '{"error":"storage"}'; exit; }
flock($fp, LOCK_EX);
$data = json_decode(stream_get_contents($fp), true);
if (!is_array($data) || !isset($data['players']) || !is_array($data['players'])) $data = ['players' => []];
$p = isset($data['players'][$uid]) && is_array($data['players'][$uid]) ? $data['players'][$uid] : null;

if ($_SERVER['REQUEST_METHOD'] === 'POST' && $uid !== '') {
    if (!is_array($p)) $p = ['name' => '', 'surname' => '', 'city' => '', 'hits' => 0, 'ts' => 0];
    $act = $_POST['act'] ?? '';
    if ($act === 'profile') {
        foreach (['name', 'surname', 'city'] as $k) {
            $p[$k] = mb_substr(trim((string)($_POST[$k] ?? '')), 0, 40);
        }
    } elseif ($act === 'hit') {
        $now = time();
        $n = max(1, min(5, (int)($_POST['n'] ?? 1))); // множитель: 1, x2 (снеговик сдался), x5 (золотой снежок)
        if ($now - (int)($p['ts'] ?? 0) >= 2) { $p['hits'] = (int)($p['hits'] ?? 0) + $n; $p['ts'] = $now; }
    }
    $p['seen'] = time();
    $data['players'][$uid] = $p;
    rewind($fp);
    ftruncate($fp, 0);
    fwrite($fp, json_encode($data, JSON_UNESCAPED_UNICODE));
}

flock($fp, LOCK_UN);
fclose($fp);

$top = [];
foreach ($data['players'] as $q) {
    if (!is_array($q) || (int)($q['hits'] ?? 0) <= 0) continue;
    $top[] = ['name' => (string)($q['name'] ?? ''), 'surname' => (string)($q['surname'] ?? ''),
              'city' => (string)($q['city'] ?? ''), 'hits' => (int)($q['hits'] ?? 0)];
}
usort($top, function ($a, $b) { return $b['hits'] <=> $a['hits']; });
$top = array_slice($top, 0, 10);

$me = is_array($p) ? ['name' => (string)($p['name'] ?? ''), 'surname' => (string)($p['surname'] ?? ''),
                     'city' => (string)($p['city'] ?? ''), 'hits' => (int)($p['hits'] ?? 0)]
                   : ['name' => '', 'surname' => '', 'city' => '', 'hits' => 0];
echo json_encode(['me' => $me, 'top' => $top], JSON_UNESCAPED_UNICODE);

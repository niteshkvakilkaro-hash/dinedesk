<?php

namespace App\Support;

use RuntimeException;
use Symfony\Component\HttpFoundation\Response;
use ZipArchive;

/**
 * A small Excel (.xlsx) writer: several sheets of rows, a bold header row that stays on
 * screen when scrolling, numbers as numbers (money with two decimals), and column widths
 * from the content. Strings are written inline, so there is no shared-string table.
 *
 *   $x = new Xlsx;
 *   $x->sheet('Bills', ['Number', 'Total'], [['INV/2026-27/0001', 525.0]], money: [1]);
 *   return $x->download('day.xlsx');
 */
class Xlsx
{
    /** @var list<array{name: string, head: list<string>, rows: iterable, money: list<int>, totals: bool}> */
    private array $sheets = [];

    /**
     * @param  list<string>  $head
     * @param  iterable<list<mixed>>  $rows
     * @param  list<int>  $money  zero-based columns shown as 0.00
     * @param  bool  $totals  add a bold total row summing the money columns
     */
    public function sheet(string $name, array $head, iterable $rows, array $money = [], bool $totals = false): self
    {
        // Sheet names: at most 31 characters, none of : \ / ? * [ ].
        $name = mb_substr(preg_replace('/[:\\\\\/?*\[\]]/', ' ', $name), 0, 31) ?: 'Sheet'.(count($this->sheets) + 1);
        $this->sheets[] = ['name' => $name, 'head' => $head, 'rows' => $rows, 'money' => $money, 'totals' => $totals];

        return $this;
    }

    /** The workbook as bytes. */
    public function build(): string
    {
        if (! $this->sheets) {
            $this->sheet('Sheet1', [], []);
        }
        $path = tempnam(sys_get_temp_dir(), 'xlsx');
        $zip = new ZipArchive;
        if ($zip->open($path, ZipArchive::OVERWRITE) !== true) {
            throw new RuntimeException('Could not create the Excel file.');
        }
        $n = count($this->sheets);
        $zip->addFromString('[Content_Types].xml', $this->contentTypes($n));
        $zip->addFromString('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            .'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            .'<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
            .'</Relationships>');
        $zip->addFromString('xl/workbook.xml', $this->workbook());
        $zip->addFromString('xl/_rels/workbook.xml.rels', $this->workbookRels($n));
        $zip->addFromString('xl/styles.xml', $this->styles());
        foreach ($this->sheets as $i => $sheet) {
            $zip->addFromString('xl/worksheets/sheet'.($i + 1).'.xml', $this->worksheet($sheet));
        }
        $zip->close();
        $bytes = (string) file_get_contents($path);
        @unlink($path);

        return $bytes;
    }

    public function download(string $filename): Response
    {
        $bytes = $this->build();

        return response($bytes, 200, [
            'Content-Type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Content-Disposition' => 'attachment; filename="'.str_replace('"', '', $filename).'"',
            'Content-Length' => (string) strlen($bytes),
        ]);
    }

    private function worksheet(array $sheet): string
    {
        $rows = [];
        $widths = array_map(fn ($h) => mb_strlen((string) $h), $sheet['head']);
        $sums = [];
        $r = 1;
        if ($sheet['head']) {
            $rows[] = $this->row($r++, $sheet['head'], [], 1, $widths);
        }
        foreach ($sheet['rows'] as $row) {
            $row = array_values((array) $row);
            foreach ($sheet['money'] as $c) {
                if (isset($row[$c]) && is_numeric($row[$c])) {
                    $sums[$c] = ($sums[$c] ?? 0) + (int) round(((float) $row[$c]) * 100);
                }
            }
            $rows[] = $this->row($r++, $row, $sheet['money'], 0, $widths);
        }
        if ($sheet['totals'] && $r > 2) {
            $total = array_fill(0, max(count($sheet['head']), 1), null);
            $total[0] = 'Total';
            foreach ($sums as $c => $paise) {
                $total[$c] = $paise / 100;
            }
            $rows[] = $this->row($r, $total, $sheet['money'], 3, $widths);
        }
        $cols = '';
        foreach ($widths as $i => $w) {
            $cols .= '<col min="'.($i + 1).'" max="'.($i + 1).'" width="'.min(60, max(8, $w + 2)).'" customWidth="1"/>';
        }
        $pane = $sheet['head'] ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' : '';

        return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            .'<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            .$pane.($cols ? "<cols>{$cols}</cols>" : '').'<sheetData>'.implode('', $rows).'</sheetData></worksheet>';
    }

    /**
     * Style ids: 0 plain, 1 header (bold, shaded), 2 money, 3 bold text (total), 4 bold money (total).
     *
     * @param  list<int>  $money
     */
    private function row(int $r, array $cells, array $money, int $style, array &$widths): string
    {
        $out = '<row r="'.$r.'">';
        foreach (array_values($cells) as $i => $v) {
            if ($v === null || $v === '') {
                continue;
            }
            $ref = self::column($i).$r;
            $isMoney = in_array($i, $money, true);
            $s = match (true) {
                $style === 1 => 1,
                $style === 3 => $isMoney ? 4 : 3,
                $isMoney => 2,
                default => 0,
            };
            if ((is_int($v) || is_float($v) || ($isMoney && is_numeric($v))) && $style !== 1) {
                $num = $isMoney ? number_format((float) $v, 2, '.', '') : (string) $v;
                $widths[$i] = max($widths[$i] ?? 0, strlen($num) + 2);
                $out .= '<c r="'.$ref.'"'.($s ? ' s="'.$s.'"' : '').'><v>'.$num.'</v></c>';

                continue;
            }
            $text = (string) $v;
            // A value starting = + - @ is text, never a formula.
            $widths[$i] = max($widths[$i] ?? 0, min(60, mb_strlen($text)));
            $out .= '<c r="'.$ref.'" t="inlineStr"'.($s ? ' s="'.$s.'"' : '').'><is><t xml:space="preserve">'.self::xml($text).'</t></is></c>';
        }

        return $out.'</row>';
    }

    public static function column(int $i): string
    {
        $s = '';
        for ($i++; $i > 0; $i = intdiv($i - 1, 26)) {
            $s = chr(65 + ($i - 1) % 26).$s;
        }

        return $s;
    }

    private static function xml(string $s): string
    {
        // Drop control characters Excel refuses, then escape.
        return htmlspecialchars(preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F]/', '', $s), ENT_XML1 | ENT_QUOTES, 'UTF-8');
    }

    private function contentTypes(int $n): string
    {
        $sheets = '';
        for ($i = 1; $i <= $n; $i++) {
            $sheets .= '<Override PartName="/xl/worksheets/sheet'.$i.'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>';
        }

        return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            .'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            .'<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            .'<Default Extension="xml" ContentType="application/xml"/>'
            .'<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
            .'<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
            .$sheets.'</Types>';
    }

    private function workbook(): string
    {
        $sheets = '';
        $seen = [];
        foreach ($this->sheets as $i => $s) {
            $name = $s['name'];
            // Names must be unique in a workbook.
            for ($k = 2; isset($seen[mb_strtolower($name)]); $k++) {
                $name = mb_substr($s['name'], 0, 28)." {$k}";
            }
            $seen[mb_strtolower($name)] = true;
            $sheets .= '<sheet name="'.self::xml($name).'" sheetId="'.($i + 1).'" r:id="rId'.($i + 1).'"/>';
        }

        return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            .'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
            .'<sheets>'.$sheets.'</sheets></workbook>';
    }

    private function workbookRels(int $n): string
    {
        $rels = '';
        for ($i = 1; $i <= $n; $i++) {
            $rels .= '<Relationship Id="rId'.$i.'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet'.$i.'.xml"/>';
        }
        $rels .= '<Relationship Id="rId'.($n + 1).'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>';

        return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            .'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'.$rels.'</Relationships>';
    }

    private function styles(): string
    {
        return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            .'<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            .'<numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00"/></numFmts>'
            .'<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
            .'<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'
            .'<fill><patternFill patternType="solid"><fgColor rgb="FFFFEDD5"/><bgColor indexed="64"/></patternFill></fill></fills>'
            .'<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
            .'<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
            .'<cellXfs count="5">'
            .'<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
            .'<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>'
            .'<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
            .'<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
            .'<xf numFmtId="164" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyNumberFormat="1"/>'
            .'</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
    }
}

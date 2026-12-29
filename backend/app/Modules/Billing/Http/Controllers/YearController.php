<?php

namespace App\Modules\Billing\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Billing\Services\YearClose;
use App\Modules\Tenancy\Support\TenantContext;
use App\Support\ApiException;
use Barryvdh\DomPDF\Facade\Pdf;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Financial years: the list (for pickers), the year summary (JSON / PDF), closing the books. */
class YearController extends Controller
{
    public function __construct(private readonly TenantContext $context, private readonly YearClose $years) {}

    public function index(): JsonResponse
    {
        return $this->ok($this->years->years($this->context->require()));
    }

    public function show(string $fy): JsonResponse
    {
        return $this->ok($this->years->summary($this->context->require(), $this->fy($fy)));
    }

    public function pdf(string $fy): Response
    {
        $tenant = $this->context->require();
        $fy = $this->fy($fy);

        return Pdf::loadView('pdf.year-summary', [
            's' => $this->years->summary($tenant, $fy),
            'demo' => (bool) $tenant->is_demo,
            'printed' => CarbonImmutable::now($tenant->timezone)->format('d M Y, g:i A'),
            'money' => fn ($v) => number_format((float) $v, 2),
        ])->setPaper('a4', 'landscape')->setOption('isFontSubsettingEnabled', true)->download("year-summary-FY-{$fy}.pdf");
    }

    public function lock(Request $request, string $fy): JsonResponse
    {
        $this->years->lock($this->context->require(), $this->fy($fy), $request->user());

        return $this->ok($this->years->years($this->context->require()), "FY {$fy} closed.");
    }

    public function unlock(Request $request, string $fy): JsonResponse
    {
        $data = $request->validate(['reason' => ['required', 'string', 'min:5', 'max:200']]);
        $this->years->unlock($this->fy($fy), $data['reason']);

        return $this->ok($this->years->years($this->context->require()), "FY {$fy} opened again.");
    }

    private function fy(string $fy): string
    {
        if (! YearClose::valid($fy)) {
            throw new ApiException('Unknown financial year.', 404, 'not_found');
        }

        return $fy;
    }
}

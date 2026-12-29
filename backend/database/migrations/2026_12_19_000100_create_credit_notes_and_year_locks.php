<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Credit notes (money given back against a paid bill, GST reduced), closed financial years
 * (no bills changed after the books are closed), and how often a bill was printed (the
 * second print is a DUPLICATE).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('invoices', function (Blueprint $table) {
            $table->decimal('credited', 12, 2)->default(0)->after('paid');
            $table->unsignedSmallInteger('print_count')->default(0)->after('void_reason');
        });

        Schema::create('credit_notes', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tenant_id')->constrained()->cascadeOnDelete();
            $table->ulid('public_id')->unique();
            $table->foreignId('invoice_id')->constrained()->cascadeOnDelete();
            $table->string('number', 30); // CN/2026-27/0001
            $table->string('financial_year', 7);
            $table->unsignedInteger('sequence');
            $table->string('reason', 200);
            $table->string('mode', 12); // how the money went back: cash | upi | card | other
            $table->string('reference', 80)->nullable();
            $table->decimal('taxable_value', 12, 2);
            $table->decimal('cgst', 12, 2);
            $table->decimal('sgst', 12, 2);
            $table->decimal('other', 12, 2)->default(0); // packaging / round-off part
            $table->decimal('total', 12, 2);
            $table->json('rates'); // [{rate, taxable, cgst, sgst}] for the GST report
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->dateTime('issued_at');
            $table->date('business_date');
            $table->timestamps();

            $table->unique(['tenant_id', 'financial_year', 'sequence']);
            $table->index(['tenant_id', 'business_date']);
        });

        Schema::create('year_locks', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tenant_id')->constrained()->cascadeOnDelete();
            $table->string('financial_year', 7);
            $table->foreignId('locked_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->unique(['tenant_id', 'financial_year']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('year_locks');
        Schema::dropIfExists('credit_notes');
        Schema::table('invoices', function (Blueprint $table) {
            $table->dropColumn(['credited', 'print_count']);
        });
    }
};

<?php

namespace Database\Seeders;

use App\Models\AiTask;
use App\Models\Application;
use App\Models\AuditLog;
use App\Models\Candidate;
use App\Models\CandidateProfile;
use App\Models\InterviewSession;
use App\Models\Job;
use App\Models\Organization;
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        // ── Organizations ────────────────────────────────────────────
        $org = Organization::create([
            'id'                  => Str::uuid(),
            'name'                => 'TechVision GmbH',
            'slug'                => 'techvision',
            'plan'                => 'professional',
            'gdpr_dpo_email'      => 'dpo@techvision.de',
            'data_retention_days' => 730,
            'billing_email'       => 'billing@techvision.de',
            'status'              => 'active',
        ]);

        $org2 = Organization::create([
            'id'     => Str::uuid(),
            'name'   => 'InnoHire BV',
            'slug'   => 'innohire',
            'plan'   => 'starter',
            'status' => 'active',
        ]);

        // ── Users ────────────────────────────────────────────────────
        $admin = User::create([
            'id'       => Str::uuid(),
            'org_id'   => $org->id,
            'name'     => 'Admin User',
            'email'    => 'admin@recruitai.com',
            'password' => Hash::make('password'),
            'role'     => 'super_admin',
            'status'   => 'active',
        ]);

        $recruiter = User::create([
            'id'       => Str::uuid(),
            'org_id'   => $org->id,
            'name'     => 'Sarah Müller',
            'email'    => 'sarah@techvision.de',
            'password' => Hash::make('password'),
            'role'     => 'recruiter',
            'status'   => 'active',
        ]);

        User::create([
            'id'       => Str::uuid(),
            'org_id'   => $org->id,
            'name'     => 'Thomas Becker',
            'email'    => 'thomas@techvision.de',
            'password' => Hash::make('password'),
            'role'     => 'hiring_manager',
            'status'   => 'active',
        ]);

        // ── Jobs ─────────────────────────────────────────────────────
        $jobs = [];
        $jobDefs = [
            ['Senior Backend Engineer',      'Engineering',  'Berlin, Germany',   'senior',    'full_time', 'hybrid',  80000, 110000],
            ['Frontend Developer (React)',   'Engineering',  'Amsterdam, NL',     'mid',       'full_time', 'remote',  60000, 85000],
            ['AI/ML Engineer',               'Engineering',  'Munich, Germany',   'senior',    'full_time', 'hybrid',  90000, 130000],
            ['Product Manager',              'Product',      'London, UK',        'mid',       'full_time', 'hybrid',  70000, 95000],
            ['DevOps Engineer',              'Infrastructure','Remote, EU',       'senior',    'full_time', 'remote',  75000, 105000],
            ['Data Scientist',               'Analytics',    'Paris, France',     'senior',    'full_time', 'hybrid',  85000, 115000],
            ['UX Designer',                  'Design',       'Berlin, Germany',   'mid',       'full_time', 'hybrid',  55000, 80000],
            ['Technical Recruiter',          'HR',           'Remote, EU',        'junior',    'full_time', 'remote',  45000, 60000],
        ];

        foreach ($jobDefs as [$title, $dept, $loc, $seniority, $type, $remote, $salMin, $salMax]) {
            $jobs[] = Job::create([
                'id'                  => Str::uuid(),
                'org_id'              => $org->id,
                'created_by'          => $recruiter->id,
                'title'               => $title,
                'description'         => "We are looking for a talented $title to join our team. You will work on cutting-edge projects in a collaborative environment.",
                'requirements'        => "3+ years of experience. Strong communication skills. Passion for technology.",
                'department'          => $dept,
                'seniority_level'     => $seniority,
                'employment_type'     => $type,
                'location'            => $loc,
                'remote_options'      => $remote,
                'salary_min'          => $salMin * 100,
                'salary_max'          => $salMax * 100,
                'salary_currency'     => 'EUR',
                'visa_sponsorship'    => rand(0, 1),
                'status'              => rand(0, 4) > 0 ? 'published' : 'draft',
                'published_at'        => now()->subDays(rand(1, 60)),
                'min_years_experience'=> rand(1, 5),
            ]);
        }

        // ── Candidates ───────────────────────────────────────────────
        $candidateDefs = [
            ['Alice',   'Johnson',  'alice@gmail.com',   'London, UK',       'senior',    8,  'British',    'settled_status',  false],
            ['Marco',   'Rossi',    'marco@gmail.com',   'Berlin, Germany',  'mid',       4,  'Italian',    'eu_citizen',      false],
            ['Priya',   'Sharma',   'priya@gmail.com',   'Amsterdam, NL',    'senior',    6,  'Indian',     'work_permit',     true],
            ['Lars',    'Hansen',   'lars@gmail.com',    'Copenhagen, DK',   'lead',      10, 'Danish',     'eu_citizen',      false],
            ['Fatima',  'Al-Rashid','fatima@gmail.com',  'Dubai → Berlin',   'mid',       5,  'UAE',        'visa_required',   true],
            ['Chen',    'Wei',      'chen@gmail.com',    'Munich, Germany',  'senior',    7,  'Chinese',    'work_permit',     true],
            ['Sophie',  'Dubois',   'sophie@gmail.com',  'Paris, France',    'mid',       3,  'French',     'eu_citizen',      false],
            ['Dmitri',  'Volkov',   'dmitri@gmail.com',  'Warsaw, Poland',   'senior',    9,  'Russian',    'work_permit',     true],
            ['Emma',    'Williams', 'emma@gmail.com',    'Amsterdam, NL',    'junior',    2,  'British',    'settled_status',  false],
            ['Pedro',   'Alves',    'pedro@gmail.com',   'Lisbon, Portugal', 'mid',       4,  'Portuguese', 'eu_citizen',      false],
            ['Anna',    'Kovač',    'anna@gmail.com',    'Zagreb, Croatia',  'senior',    6,  'Croatian',   'eu_citizen',      false],
            ['James',   'Okafor',   'james@gmail.com',   'Lagos → London',   'mid',       5,  'Nigerian',   'visa_required',   true],
        ];

        $candidates = [];
        foreach ($candidateDefs as [$fn, $ln, $email, $loc, $seniority, $exp, $nationality, $visa, $sponsorship]) {
            $c = Candidate::create([
                'id'                  => Str::uuid(),
                'org_id'              => $org->id,
                'first_name'          => $fn,
                'last_name'           => $ln,
                'email'               => $email,
                'phone'               => '+44 7' . rand(100, 999) . ' ' . rand(100000, 999999),
                'current_location'    => $loc,
                'seniority_level'     => $seniority,
                'experience_years'    => $exp,
                'nationality'         => $nationality,
                'current_visa_status' => $visa,
                'requires_sponsorship'=> $sponsorship,
                'gdpr_consent_given'  => true,
                'gdpr_consent_date'   => now()->subDays(rand(1, 90)),
                'ai_parse_status'     => 'completed',
                'ranking_score'       => round(rand(50, 95) / 100, 2),
                'source'              => collect(['linkedin', 'direct', 'referral', 'job_board'])->random(),
                'status'              => 'active',
            ]);

            // Create profile for each candidate
            CandidateProfile::create([
                'id'           => Str::uuid(),
                'candidate_id' => $c->id,
                'org_id'       => $org->id,
                'summary'      => "Experienced {$seniority} professional with {$exp} years in the industry. Strong background in software development and team collaboration.",
                'skills'       => json_encode($this->randomSkills()),
                'languages'    => json_encode([['language' => 'English', 'proficiency' => 'native'], ['language' => 'German', 'proficiency' => 'intermediate']]),
                'work_experience' => json_encode([
                    ['company' => 'Previous Corp', 'title' => 'Senior Developer', 'start_date' => '2021-01', 'end_date' => null, 'description' => 'Led backend development team.'],
                    ['company' => 'StartupXYZ',    'title' => 'Developer',        'start_date' => '2019-06', 'end_date' => '2020-12', 'description' => 'Full stack development.'],
                ]),
                'education' => json_encode([
                    ['institution' => 'Technical University Berlin', 'degree' => 'MSc', 'field' => 'Computer Science', 'start_date' => '2016', 'end_date' => '2018'],
                ]),
                'extracted_by'          => 'gpt-4o',
                'extraction_confidence' => round(rand(75, 99) / 100, 2),
                'language_detected'     => 'en',
                'is_current'            => true,
                'version'               => 1,
            ]);

            $candidates[] = $c;
        }

        // ── Applications ─────────────────────────────────────────────
        $stages = ['applied', 'screening', 'phone_review', 'technical', 'interview', 'offer', 'hired', 'rejected'];
        $recommendations = ['invite', 'review', 'reject'];
        $applications = [];

        foreach ($candidates as $i => $candidate) {
            $jobsToApply = collect($jobs)->random(rand(1, 3));
            foreach ($jobsToApply as $job) {
                $stage = $stages[array_rand($stages)];
                $app = Application::create([
                    'id'               => Str::uuid(),
                    'org_id'           => $org->id,
                    'job_id'           => $job->id,
                    'candidate_id'     => $candidate->id,
                    'status'           => 'active',
                    'stage'            => $stage,
                    'ranking_score'    => round(rand(40, 95) / 100, 3),
                    'ai_recommendation'=> $recommendations[array_rand($recommendations)],
                    'ai_reasoning'     => "Candidate has strong skills match with {$job->title} requirements. Experience aligns well with expectations.",
                    'source'           => $candidate->source,
                    'applied_at'       => now()->subDays(rand(1, 45)),
                ]);
                $applications[] = $app;
            }
        }

        // ── AI Tasks ─────────────────────────────────────────────────
        $taskTypes   = ['cv_parse', 'rank', 'email', 'interview', 'visa_assess'];
        $taskStatuses = ['completed', 'completed', 'completed', 'pending', 'awaiting_review', 'failed'];

        foreach ($candidates as $candidate) {
            $status = $taskStatuses[array_rand($taskStatuses)];
            AiTask::create([
                'id'                   => Str::uuid(),
                'org_id'               => $org->id,
                'type'                 => 'cv_parse',
                'entity_type'          => 'candidate',
                'entity_id'            => $candidate->id,
                'status'               => $status,
                'attempts'             => rand(1, 3),
                'requires_human_review'=> $status === 'awaiting_review',
                'review_reason'        => $status === 'awaiting_review' ? 'low_confidence' : null,
                'started_at'           => now()->subHours(rand(1, 48)),
                'completed_at'         => in_array($status, ['completed', 'failed']) ? now()->subHours(rand(0, 10)) : null,
            ]);
        }

        foreach (array_slice($applications, 0, 10) as $app) {
            $status = $taskStatuses[array_rand($taskStatuses)];
            AiTask::create([
                'id'          => Str::uuid(),
                'org_id'      => $org->id,
                'type'        => 'rank',
                'entity_type' => 'application',
                'entity_id'   => $app->id,
                'status'      => $status,
                'attempts'    => 1,
            ]);
        }

        // ── Interview Sessions ────────────────────────────────────────
        $interviewableApps = collect($applications)->filter(fn($a) => in_array($a->stage, ['technical', 'interview', 'offer', 'hired']))->take(8);
        foreach ($interviewableApps as $app) {
            InterviewSession::create([
                'id'             => Str::uuid(),
                'org_id'         => $org->id,
                'application_id' => $app->id,
                'type'           => collect(['ai_first_round', 'human', 'panel'])->random(),
                'template'       => collect(['technical', 'behavioural', 'mixed'])->random(),
                'language'       => 'en',
                'overall_score'  => round(rand(55, 95) / 100, 3),
                'recommendation' => collect(['proceed', 'hold', 'reject'])->random(),
                'status'         => collect(['completed', 'scheduled', 'completed'])->random(),
                'scheduled_at'   => now()->subDays(rand(1, 20)),
                'completed_at'   => now()->subDays(rand(0, 10)),
                'dimension_scores' => json_encode([
                    'technical'     => round(rand(60, 95) / 100, 2),
                    'communication' => round(rand(60, 95) / 100, 2),
                    'culture_fit'   => round(rand(60, 95) / 100, 2),
                ]),
                'strengths' => json_encode(['Strong problem-solving', 'Clear communication', 'Team player']),
                'concerns'  => json_encode(['Limited cloud experience']),
            ]);
        }

        // ── Audit Logs ───────────────────────────────────────────────
        $actions = [
            'auth.login.success', 'candidate.created', 'candidate.updated',
            'job.published', 'application.stage.changed', 'ai_task.reviewed',
            'application.created', 'job.created', 'user.created',
        ];
        foreach (range(1, 30) as $i) {
            AuditLog::insert([
                'org_id'      => $org->id,
                'actor_id'    => $admin->id,
                'actor_name'  => $admin->name,
                'actor_type'  => rand(0, 4) === 0 ? 'ai_agent' : 'user',
                'action'      => $actions[array_rand($actions)],
                'subject_type'=> 'candidate',
                'subject_id'  => $candidates[array_rand($candidates)]->id,
                'metadata'    => json_encode(['source' => 'seeder']),
                'ip_address'  => '192.168.' . rand(0, 255) . '.' . rand(1, 254),
                'occurred_at' => now()->subHours(rand(0, 720)),
            ]);
        }
    }

    private function randomSkills(): array
    {
        $pool = [
            'PHP', 'Laravel', 'Python', 'FastAPI', 'JavaScript', 'TypeScript',
            'React', 'Vue.js', 'Node.js', 'PostgreSQL', 'MySQL', 'Redis',
            'Docker', 'Kubernetes', 'AWS', 'GCP', 'Terraform', 'CI/CD',
            'Machine Learning', 'PyTorch', 'TensorFlow', 'LangChain', 'OpenAI',
            'Elasticsearch', 'RabbitMQ', 'Kafka', 'GraphQL', 'REST APIs',
        ];
        shuffle($pool);
        return array_slice($pool, 0, rand(5, 12));
    }
}

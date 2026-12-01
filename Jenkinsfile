// Jenkinsfile — em-wholesales
pipeline {

    // Run on any available executor.
    agent any

    // Reference the Node tool configured in Manage Jenkins → Tools.
    // Name must match exactly ("Node22").
    tools {
        nodejs 'Node22'
    }

    // Env vars for every stage.
    environment {
        CI = 'true'          // non-interactive npm
        // CRA's test runner watches by default. In CI it must exit after one run.
        // CI=true already does this, but set it explicitly so it's obvious.
        CI_TEST = 'true'
    }

    stages {

        // ── Stage 1: install root deps ──
        stage('Install Root') {
            steps {
                // npm ci = reproducible install from lockfile; fallback to npm install.
                sh 'npm ci || npm install'
            }
        }

        // ── Stage 2: install frontend deps (needed before test/build) ──
        stage('Install Frontend') {
            steps {
                // Your root script "install:frontend" = cd frontend && npm install.
                sh 'npm run install:frontend'
            }
        }

        // ── Stage 3: run frontend tests ──
        stage('Test Frontend') {
            steps {
                // "test" lives in frontend/package.json, not root.
                // --prefix ./frontend tells npm to run it there.
                // CI=true makes react-scripts test run once and exit (no watch mode).
                // --watchAll=false is the explicit CRA flag for the same thing.
                // --passWithNoTests prevents failure if the repo has zero test files yet.
                sh 'npm test --prefix ./frontend -- --watchAll=false --passWithNoTests'
            }
        }

        // ── Stage 4: build frontend ──
        stage('Build') {
            steps {
                // Keep existing lint warnings visible without failing the frontend build.
                sh 'CI=false npm --prefix frontend run build'
            }
        }

        // ── Stage 5: install backend deps ──
        stage('Install Backend') {
            steps {
                // Root script "install:backend" = cd backend && npm install.
                sh 'npm run install:backend'
            }
        }
    }

    post {
        always {
            // Runs regardless of pass/fail.
            echo 'em-wholesales pipeline finished.'
        }
        success {
            echo 'Build succeeded — safe to deploy or merge.'
        }
        failure {
            echo 'Build failed — check the stage logs above.'
        }
    }
}
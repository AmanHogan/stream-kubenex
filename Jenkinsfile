// Build the images in-cluster with kaniko, push them to the LAN registry, then
// bump their tags in kubernetes-homelab. ArgoCD sees that commit and deploys it.
// No Docker on the Mac, no port-forward, no crane.
//
// Two images, built only when their folder changed:
//   downloader/ -> stream-kubenex      (FastAPI + yt-dlp; the stream pod)
//   frontend/   -> stream-kubenex-web  (Next.js; the stream-web pod)
// A web-only change never restarts the stream pod, so uploads keep running.

pipeline {
  agent {
    kubernetes {
      yaml '''
apiVersion: v1
kind: Pod
spec:
  containers:
    - name: kaniko
      image: gcr.io/kaniko-project/executor:v1.23.2-debug
      command: ["sleep"]
      args: ["infinity"]
      tty: true
    # kaniko builds into its own container's file system, so each image gets one.
    - name: kaniko-web
      image: gcr.io/kaniko-project/executor:v1.23.2-debug
      command: ["sleep"]
      args: ["infinity"]
      tty: true
    # The official kustomize image. It is Alpine with git, so this one container
    # clones the infra repo, sets the image tag, and pushes.
    - name: kustomize
      image: registry.k8s.io/kustomize/kustomize:v5.7.1
      command: ["sleep"]
      args: ["infinity"]
      tty: true
'''
    }
  }

  // No webhook: GitHub cannot reach Jenkins on the LAN. Poll instead.
  triggers {
    pollSCM('H/3 * * * *')
  }

  options {
    disableConcurrentBuilds()
    buildDiscarder(logRotator(numToKeepStr: '20'))
  }

  environment {
    REGISTRY   = "192.168.4.245:5001"
    IMAGE      = "stream-kubenex"
    WEB_IMAGE  = "stream-kubenex-web"
    INFRA_REPO = "github.com/AmanHogan/kubernetes-homelab.git"
    OVERLAY    = "apps/stream-kubenex/overlays/prod"
  }

  stages {
    stage('Tag') {
      steps {
        script {
          // Build number for order, commit for traceability: e.g. 7-3482c63.
          env.TAG = "${env.BUILD_NUMBER}-${env.GIT_COMMIT.take(7)}"
        }
        echo "Image tag: ${env.TAG}"
      }
    }

    stage('What changed') {
      steps {
        script {
          // Build an image when its folder changed since the last good build.
          // No good build yet, or a history git cannot diff: build both.
          def prev = env.GIT_PREVIOUS_SUCCESSFUL_COMMIT ?: ''
          def changed = { String dir ->
            sh(script: """
              if [ -z "${prev}" ] || ! git cat-file -e "${prev}^{commit}" 2>/dev/null; then echo true
              elif git diff --name-only "${prev}" "${env.GIT_COMMIT}" | grep -q '^${dir}/'; then echo true
              else echo false; fi
            """, returnStdout: true).trim()
          }
          env.BUILD_APP = changed('downloader')
          env.BUILD_WEB = changed('frontend')
        }
        echo "Build downloader: ${env.BUILD_APP}. Build web: ${env.BUILD_WEB}."
      }
    }

    stage('Build & Push downloader') {
      when { environment name: 'BUILD_APP', value: 'true' }
      steps {
        container('kaniko') {
          // The cache repo keeps the apt/pip/deno layers, so a code-only change
          // builds in about a minute.
          sh '''
            /kaniko/executor \
              --context "$(pwd)/downloader" \
              --dockerfile "$(pwd)/downloader/Dockerfile" \
              --destination ${REGISTRY}/${IMAGE}:${TAG} \
              --destination ${REGISTRY}/${IMAGE}:latest \
              --cache=true --cache-repo=${REGISTRY}/${IMAGE}/cache \
              --insecure --skip-tls-verify --insecure-registry=${REGISTRY}
          '''
        }
      }
    }

    stage('Build & Push web') {
      when { environment name: 'BUILD_WEB', value: 'true' }
      steps {
        container('kaniko-web') {
          // The npm ci layer is cached, so a code-only change only runs next build.
          sh '''
            /kaniko/executor \
              --context "$(pwd)/frontend" \
              --dockerfile "$(pwd)/frontend/Dockerfile" \
              --destination ${REGISTRY}/${WEB_IMAGE}:${TAG} \
              --destination ${REGISTRY}/${WEB_IMAGE}:latest \
              --cache=true --cache-repo=${REGISTRY}/${WEB_IMAGE}/cache \
              --insecure --skip-tls-verify --insecure-registry=${REGISTRY}
          '''
        }
      }
    }

    stage('Update manifest & push (GitOps)') {
      when { expression { env.BUILD_APP == 'true' || env.BUILD_WEB == 'true' } }
      steps {
        container('kustomize') {
          withCredentials([usernamePassword(credentialsId: 'github-pat',
                                             usernameVariable: 'GIT_USER',
                                             passwordVariable: 'GIT_TOKEN')]) {
            sh '''
              git config --global user.email "jenkins@k3s.local"
              git config --global user.name "jenkins-ci"

              rm -rf infra
              git clone "https://${GIT_USER}:${GIT_TOKEN}@${INFRA_REPO}" infra
              cd infra

              # Set the tag in the overlay's images: list. Kustomize applies it to
              # every container that uses ${REGISTRY}/${IMAGE}, and only those.
              # Only the images this build made.
              MSG=""
              if [ "${BUILD_APP}" = "true" ]; then
                ( cd ${OVERLAY} && kustomize edit set image ${REGISTRY}/${IMAGE}:${TAG} )
                MSG="${IMAGE}:${TAG}"
              fi
              if [ "${BUILD_WEB}" = "true" ]; then
                ( cd ${OVERLAY} && kustomize edit set image ${REGISTRY}/${WEB_IMAGE}:${TAG} )
                MSG="${MSG:+$MSG and }${WEB_IMAGE}:${TAG}"
              fi

              git add ${OVERLAY}/kustomization.yaml
              git commit -m "Deploy ${MSG}" || { echo "No manifest change"; exit 0; }
              git push origin master
            '''
          }
        }
      }
    }
  }

  post {
    success {
      echo "Tag ${TAG} (downloader: ${env.BUILD_APP}, web: ${env.BUILD_WEB}) set in ${OVERLAY}. ArgoCD will deploy it."
    }
  }
}
